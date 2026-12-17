/**
 * 构建静态 JSON 分片（v4.20）：首批之外的条目切分为 ≤30KB 分片。
 *
 * 输出：
 *   public/data/<category>-<lang>-<n>.json   本地化后的 ClientItem 数组（n 从 1 开始）
 *   public/data/<category>-manifest.json     首批数量、分片数
 *
 * 数据来源（v4.20）：src/content/<category>/<YYYY>/<category>.json 按 entry id 合并后统一排序。
 * 结构：
 *   四类（block）：每个来源展开为一个 ClientItem，sourceId=`<entryKey>:<blockIndex>-<sourceIndex>`
 *   两类（flat）：每个条目自身即来源，sourceId=`<entryKey>:f-<index>`
 * 序列化逻辑与 src/lib/data.ts 一致；构建后断言 sourceId 全站无重复。
 */
import { mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const contentDir = join(root, 'src/content');
const blockCategories = ['events', 'magazine', 'fanmeeting', 'airport'];
const flatCategories = ['candid', 'daily'];
const categories = [...blockCategories, ...flatCategories];
const LANGS = ['zh', 'en', 'ko'];
const OUT = join(root, 'public/data');
const MAX_BYTES = 30 * 1024;
const MAX_ITEMS = 12;
const INITIAL = 12;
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
  if (/^\d{4}$/.test(date)) return `${date}-01-01`;
  return /^\d{4}-\d{2}$/.test(date) ? `${date}-01` : date;
}
/** entry id 含路径（2026/events）→ DOM / 排序用 key（2026-events） */
function entryKey(id) {
  return id.replaceAll('/', '-');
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
/** 从 YouTube 来源页提取视频 ID（与 src/lib/video-providers.ts 保持一致） */
function extractYoutubeVideoId(url) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') return parsed.pathname.split('/').filter(Boolean)[0] ?? null;
    if (host !== 'youtube.com' && !host.endsWith('.youtube.com')) return null;
    const v = parsed.searchParams.get('v');
    if (v) return v;
    const match = parsed.pathname.match(/^\/(?:embed|shorts|v)\/([^/?#]+)/i);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

/** 未显式填 poster 的 YouTube 视频自动补充 sddefault 封面（体积更小、加载更快） */
function youtubeDefaultPoster(url) {
  const id = extractYoutubeVideoId(url);
  return id ? `https://img.youtube.com/vi/${encodeURIComponent(id)}/sddefault.jpg` : null;
}
/** IG 帖子链接规则（与 src/lib/instagram.ts 保持一致） */
const INSTAGRAM_POST_PATTERN =
  /^https?:\/\/(?:www\.)?instagram\.com\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i;
function isInstagramPost(url) {
  return typeof url === 'string' && INSTAGRAM_POST_PATTERN.test(url);
}
/** 首项 IG 帖子无 poster 时的三语提示图（与 src/lib/instagram.ts 一致） */
const IG_HINT_IMAGE = '/images/placeholder-ig-post.webp';
function serializeMedia(raw) {
  if (typeof raw === 'string') return { kind: 'image', url: assetPath(raw) };
  // IG 帖子对象：{ url, poster? } → 图片类媒体项，poster 仅用于卡片首图
  if (isInstagramPost(raw.url)) {
    return {
      kind: 'image',
      url: raw.url,
      ...(raw.poster ? { poster: assetPath(raw.poster) } : {}),
    };
  }
  const poster = raw.poster || youtubeDefaultPoster(raw.url);
  return {
    kind: 'video',
    // 本地视频路径（/videos/...）套 base；http(s) 来源页原样输出
    url: raw.url.startsWith('/') ? assetPath(raw.url) : raw.url,
    ...(poster ? { poster: assetPath(poster) } : {}),
    ...(raw.embed ? { embed: raw.embed } : {}),
    ...(raw.duration ? { duration: raw.duration } : {}),
  };
}

/** 媒体数组 → 卡片首图（与 data.ts 的 deriveThumbnail 保持一致） */
function deriveThumbnail(media) {
  const first = media[0];
  if (!first) return '';
  if (first.kind === 'video') return first.poster ?? '';
  if (isInstagramPost(first.url)) return first.poster ?? assetPath(IG_HINT_IMAGE);
  return first.url;
}

/** 来源 → 本地化 ClientItem（与 data.ts serializeSource 一致） */
function serializeSource(source, meta, lang) {
  const media = (source.media ?? []).map(serializeMedia);
  const sortKey = normalizeDateKey(meta.date);
  const thumbnail = deriveThumbnail(media);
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

/** 递归列出某集合目录下的全部 .json（.bak 自动跳过） */
function listJsonFiles(category) {
  const base = join(contentDir, category);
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

/** entry id = 相对集合目录的路径去扩展名（2026/events） */
function entryIdOf(category, file) {
  const rel = file.slice(join(contentDir, category).length + 1).replaceAll('\\', '/');
  return rel.replace(/\.json$/, '');
}

/** 读取源数据 → 展平为 { source, meta } 列表，按排序键倒序 */
function loadOrdered(category) {
  const entries = [];
  let groupIndex = 0;

  for (const file of listJsonFiles(category)) {
    const id = entryIdOf(category, file);
    const key = entryKey(id);
    const payload = JSON.parse(readFileSync(file, 'utf8'));
    const rawItems = Array.isArray(payload) ? payload : payload.items ?? [];

    if (blockCategories.includes(category)) {
      rawItems.forEach((block, bIndex) => {
        block.sources.forEach((source, sIndex) => {
          entries.push({
            source,
            // 区块原始标题，按语言序列化时用
            rawTitle: block.title,
            meta: {
              sourceId: `${key}:${bIndex}-${sIndex}`,
              groupIndex: groupIndex++,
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
            sourceId: `${key}:f-${index}`,
            groupIndex: groupIndex++,
            title: pickText(item.title, 'zh'),
            date: item.date,
            category,
          },
        });
      });
    }
  }

  return entries.sort((a, b) => {
    const ka = normalizeDateKey(a.meta.date);
    const kb = normalizeDateKey(b.meta.date);
    return (
      kb.localeCompare(ka) ||
      a.meta.sourceId.localeCompare(b.meta.sourceId, undefined, { numeric: true })
    );
  });
}

let totalChunks = 0;
const duplicateIds = [];

/**
 * 断言某个分类的 sourceId 在「首批 + 全部分片」范围内唯一。
 * 注意：sourceId 与语言无关，所以只在分类内部断言，不跨语言比较。
 */
function assertUniqueCategory(category, ids) {
  const seen = new Set();
  for (const id of ids) {
    if (seen.has(id)) duplicateIds.push(`${id}（${category}）`);
    else seen.add(id);
  }
}

for (const category of categories) {
  const ordered = loadOrdered(category);
  const initial = ordered.slice(0, INITIAL); // 首批 12 条由页面内嵌
  const rest = ordered.slice(INITIAL); // 其余进分片
  const manifest = {
    category,
    total: ordered.length,
    initial: Math.min(INITIAL, ordered.length),
    chunkCount: {},
  };

  assertUniqueCategory(category, ordered.map((entry) => entry.meta.sourceId));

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

    // 分片条目必须等于「非首批」部分，且不与首批重复（语言间同一 sourceId 属正常）
    if (serialized.length !== rest.length) {
      duplicateIds.push(`${category}-${lang} 分片条数 ${serialized.length} ≠ 非首批 ${rest.length}`);
    }
    assertUniqueCategory(category, serialized.map((entry) => entry.sourceId));
  }

  writeFileSync(join(OUT, `${category}-manifest.json`), JSON.stringify(manifest), 'utf8');
  console.log(
    `📦 ${category}: ${ordered.length} 个来源（首批 ${manifest.initial}）→ 分片 ${JSON.stringify(manifest.chunkCount)}`,
  );
}

if (duplicateIds.length) {
  console.error(`\n❌ sourceId 重复 ${duplicateIds.length} 项（同分类内必须唯一）：`);
  duplicateIds.slice(0, 20).forEach((d) => console.error(`  - ${d}`));
  process.exit(1);
}

console.log(`\n分片生成完成：共 ${totalChunks} 个分片，输出至 public/data/。`);
console.log('✅ sourceId 唯一性断言通过（按分类校验，不跨语言比较）。');
