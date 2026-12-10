/**
 * 一次性导入脚本：把 docs/highzium_post_sum.json 的 96 条来源按内容归档进
 * 六个分类集合（events / magazine / fanmeeting / airport / candid / daily）
 * 与 works.json 的花絮数组。
 *
 * 规则：
 *  1. 花絮且属于某部作品（Doctor X / 泪之女王）→ 追加到该作品 behindScenes；
 *  2. 粉丝见面会 / 生日咖啡厅 / 巡演关键词 → fanmeeting；
 *  3. 机场、路透关键词 → airport / candid；
 *  4. 杂志类型或画报/刊名关键词 → magazine；
 *  5. 新闻稿（其他类型的报道）→ events；
 *  6. 其余（日常、YouTube 日常物料、简历照）→ daily。
 *  已被 works.json 收录过的图片按「同目录 + 同名（忽略 -scaled / -WxH 后缀）」去重跳过。
 *
 * 运行：node scripts/import-highzium.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DRY = process.argv.includes('--dry');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const writeJson = (p, data) => writeFileSync(join(root, p), `${JSON.stringify(data, null, 2)}\n`, 'utf8');

const posts = readJson('docs/highzium_post_sum.json');
const worksDoc = readJson('src/content/works/works.json');

/** 图片去重键：同目录 + 去掉 WordPress 尺寸后缀的文件名 */
function mediaKey(url) {
  if (typeof url !== 'string') return '';
  const path = decodeURIComponent(url.split('?')[0]);
  const slash = path.lastIndexOf('/');
  const dir = path.slice(0, slash);
  const base = path
    .slice(slash + 1)
    .replace(/-\d+x\d+(?=\.)/, '')
    .replace(/-scaled(?=\.)/, '');
  return `${dir}/${base}`;
}

/** 收集对象里所有 http(s) 字符串 */
function collectUrls(node, acc = []) {
  if (typeof node === 'string') {
    if (node.startsWith('http')) acc.push(node);
  } else if (Array.isArray(node)) {
    node.forEach((child) => collectUrls(child, acc));
  } else if (node && typeof node === 'object') {
    Object.values(node).forEach((child) => collectUrls(child, acc));
  }
  return acc;
}

const usedKeys = new Set(collectUrls(worksDoc, []).map(mediaKey));
/** 已入库视频（按 embed 地址去重） */
const usedEmbeds = new Set(
  collectUrls(worksDoc, []).filter((url) => /youtube\.com\/embed\//.test(url)),
);

/* ── 分类关键词 ───────────────────────────────────────────── */
const WORK_RULES = [
  { work: 'Doctor X：白色黑手党时代', keys: ['Doctor X', '닥터X', '계수정', '桂秀晶', '九西大学医院', '구서대병원'] },
  { work: '眼泪女王', keys: ['泪之女王', '눈물의 여왕', '홍해인', '洪海仁'] },
];
const FM_KEYS = ['粉丝见面会', '팬미팅', '팬 미팅', '巡演', '투어', 'BE MY ONE', 'WONEDERLAND', '生日咖啡厅', '생일 카페', '粉丝咖啡厅', '팬카페', 'Beehind'];
const AIR_KEYS = ['机场', '공항'];
const CANDID_KEYS = ['路透', '偶遇', '目击', '饭拍', '직캠', '路人'];
const MAG_KEYS = ['画报', '화보', '杂志', 'Magazine', 'Vogue', '보그', 'ELLE', '엘르', 'Marie Claire', '마리끌레르', 'Cosmopolitan', '코스모', 'Bazaar', '바자', 'Allure', '얼루어', 'Noblesse', '노블레스', '封面', '표지'];

const hasAny = (text, keys) => keys.some((key) => text.includes(key));

/** 人工复核后的定向修正（按原始数组下标） */
const OVERRIDES = {
  68: 'events', // 泪之女王 收官报道 = 新闻稿
  83: 'works:眼泪女王', // 「帖子女王」= 泪之女王 海报拍摄花絮，正文未写剧名
  91: 'daily', // 官方艺术家档案（自我介绍长文 + 履历照）
  94: 'daily', // 新简历画报 = 个人物料，与 daily[34] 同源
  69: 'works:眼泪女王', // YouTube「金智媛是女王」为剧集宣传物料
  76: 'works:眼泪女王', // YouTube「Queen's LookBook」为剧中造型物料
  81: 'works:眼泪女王', // YouTube「金智媛是女王」（同 69，另一版本）
};

for (const [index, post] of posts.entries()) {
  const text = [post.title, post.title_zh, post.description, post.description_zh].join(' ');
  const work = WORK_RULES.find((rule) => hasAny(text, rule.keys))?.work ?? null;
  const type = post.type;
  let dest;
  let reason;

  if (OVERRIDES[index]) {
    dest = OVERRIDES[index];
    reason = '人工复核';
  } else if (type === '花絮' && work) {
    dest = `works:${work}`;
    reason = '作品花絮';
  } else if (hasAny(text, FM_KEYS)) {
    dest = 'fanmeeting';
    reason = '粉丝见面会/生日咖啡厅';
  } else if (hasAny(text, AIR_KEYS)) {
    dest = 'airport';
    reason = '机场关键词';
  } else if (hasAny(text, CANDID_KEYS)) {
    dest = 'candid';
    reason = '路透关键词';
  } else if (type === '杂志' || hasAny(text, MAG_KEYS)) {
    dest = 'magazine';
    reason = type === '杂志' ? '杂志类型' : '画报关键词';
  } else if (post.title_zh.startsWith('[YOUTUBE]')) {
    dest = work ? `works:${work}` : 'daily';
    reason = 'YouTube 物料';
  } else if (type === '活动') {
    dest = 'events';
    reason = '活动类型';
  } else if (type === '其他') {
    dest = 'events';
    reason = '新闻稿';
  } else {
    dest = 'daily';
    reason = '日常/幕后兜底';
  }

  post._dest = dest;
  post._reason = reason;
}

/** 按分类规则生成标签 slug（须已在 src/data/tags.json 注册） */
function buildTags(dest, text) {
  const tags = [];
  if (dest === 'magazine') {
    tags.push('magazine-shoot');
    if (hasAny(text, ['封面', '표지'])) tags.push('cover');
  } else if (dest === 'fanmeeting') {
    tags.push('fan-interaction');
    if (hasAny(text, ['舞台', '무대'])) tags.push('stage');
  } else if (dest === 'events') {
    if (hasAny(text, ['红毯', '레드카펫'])) tags.push('red-carpet');
    if (hasAny(text, ['礼服', '드레스'])) tags.push('gown');
    if (hasAny(text, ['采访', '인터뷰', '问答'])) tags.push('interview');
    if (hasAny(text, ['幕后', '비하인드'])) tags.push('behind-scenes');
  } else if (dest === 'airport') {
    tags.push('airport-look');
  } else if (dest === 'daily') {
    if (hasAny(text, ['幕后', '비하인드', 'BLOG', 'POST'])) tags.push('behind-scenes');
  }
  return [...new Set(tags)];
}

/** 帖子 → 站内媒体项数组（图片字符串 / 视频对象） */
function buildMedia(post) {
  const media = [];
  let skipped = 0;
  let gifs = 0;
  for (const entry of post.media) {
    const isEmbed = typeof entry === 'string' && /youtube\.com\/embed\//.test(entry);
    if (isEmbed) {
      // 视频按 embed 地址去重，避免重复运行脚本时重复追加
      if (usedEmbeds.has(entry)) {
        skipped += 1;
        continue;
      }
      usedEmbeds.add(entry);
      const poster = post.media.find((item) => typeof item === 'string' && !/youtube\.com\/embed\//.test(item));
      media.push({ url: post.url, embed: entry, ...(poster ? { poster } : {}) });
      continue;
    }
    // 按需求剔除 GIF 动图，不导入站内媒体
    if (/\.gif$/i.test(entry.split('?')[0])) {
      gifs += 1;
      continue;
    }
    const key = mediaKey(entry);
    if (usedKeys.has(key)) {
      skipped += 1;
      continue;
    }
    usedKeys.add(key);
    media.push(entry);
  }
  return { media, skipped, gifs };
}

/** 清理源文本：去 BOM、首尾空白 */
const clean = (text) => (typeof text === 'string' ? text.replace(/^\uFEFF/, '').trim() : text);

const localized = (zh, ko) => {
  const zhText = clean(zh);
  const koText = clean(ko);
  return koText && koText !== zhText ? { zh: zhText, ko: koText } : zhText;
};

/* ── 1. 作品花絮：追加到 works.json 对应条目 ───────────────── */
const worksBuckets = new Map();
for (const post of posts.filter((item) => item._dest.startsWith('works:'))) {
  const title = post._dest.slice('works:'.length);
  const { media, skipped, gifs } = buildMedia(post);
  post._added = media.length;
  post._skipped = skipped;
  post._gifs = gifs;
  if (!media.length) continue;
  const list = worksBuckets.get(title) ?? [];
  list.push(...media);
  worksBuckets.set(title, list);
}

for (const item of worksDoc.items) {
  const title = typeof item.title === 'string' ? item.title : item.title.zh;
  const extra = worksBuckets.get(title);
  if (!extra) continue;
  item.behindScenes = [...(item.behindScenes ?? []), ...extra];
}

/* ── 2. 六个分类集合 ──────────────────────────────────────── */
const BLOCK_CATEGORIES = ['events', 'magazine', 'fanmeeting', 'airport'];
const FLAT_CATEGORIES = ['candid', 'daily'];
const buckets = Object.fromEntries([...BLOCK_CATEGORIES, ...FLAT_CATEGORIES].map((c) => [c, []]));

for (const post of posts) {
  if (post._dest.startsWith('works:')) continue;
  const dest = post._dest;
  const text = [post.title, post.title_zh, post.description, post.description_zh].join(' ');
  const { media, skipped, gifs } = buildMedia(post);
  post._added = media.length;
  post._skipped = skipped;
  post._gifs = gifs;
  if (!media.length) {
    post._allDup = true;
    continue;
  }
  const title = localized(post.title_zh, post.title);
  const description = post.description_zh ? localized(post.description_zh, post.description) : undefined;
  const tags = buildTags(dest, text);

  if (BLOCK_CATEGORIES.includes(dest)) {
    buckets[dest].push({
      date: post.date,
      title,
      sources: [
        {
          sourceUrl: post.url,
          ...(tags.length ? { tags } : {}),
          ...(description ? { description } : {}),
          media,
        },
      ],
    });
  } else {
    buckets[dest].push({
      date: post.date,
      title,
      ...(tags.length ? { tags } : {}),
      ...(description ? { description } : {}),
      sourceUrl: post.url,
      media,
    });
  }
}

const EMPTY_NOTE = '  （本区块当前无 highzium 来源数据：96 条来源中无机场/路透类内容）';

for (const category of [...BLOCK_CATEGORIES, ...FLAT_CATEGORIES]) {
  const doc = readJson(`src/content/${category}/${category}.json`);
  const items = buckets[category].sort(
    (a, b) => b.date.localeCompare(a.date) || String(a.title).localeCompare(String(b.title)),
  );
  const next = { _comment: doc._comment, items };
  if (!items.length && !doc._comment.some((line) => line.includes('本区块当前无'))) {
    next._comment = [...doc._comment, EMPTY_NOTE];
  }
  if (!DRY) writeJson(`src/content/${category}/${category}.json`, next);
}

if (!DRY) writeJson('src/content/works/works.json', worksDoc);

/* ── 3. 生成归档清单文档 docs/归档清单.md ───────────────── */
const DEST_LABEL = {
  events: '活动（events）',
  magazine: '杂志（magazine）',
  fanmeeting: '粉丝见面会（fanmeeting）',
  airport: '机场照（airport）',
  candid: '路人照（candid）',
  daily: '日常照（daily）',
};
const docLines = [
  '# highzium 来源归档清单',
  '',
  `- 数据源：\`docs/highzium_post_sum.json\`（${posts.length} 条）`,
  '- 归档字段：序号（源 JSON 顺序，从 1 起）/ 日期 / 来源类型 / 标题（中文）/ 归档类别 / 媒体数',
  '- 归档规则：作品花絮 → `works.json` 的 `behindScenes`；粉丝见面会、生日咖啡厅、巡演 → fanmeeting；',
  '  画报与杂志 → magazine；活动与新闻稿 → events；机场 → airport；路透 → candid；日常与 YouTube 日常物料 → daily。',
  '- 剔除：GIF 动图（`*.gif`）不导入。',
  '- 去重：与 `works.json` 已收录图片「同目录 + 同名（忽略 -scaled / -WxH 尺寸后缀）」的媒体跳过；整条全为重复时该条不入库。',
  '',
  '| 序号 | 日期 | 来源类型 | 标题 | 归档类别 | 媒体数 | 备注 |',
  '| ---: | --- | --- | --- | --- | ---: | --- |',
];
for (const [index, post] of posts.entries()) {
  const label = post._dest.startsWith('works:')
    ? `作品·花絮 → ${post._dest.slice('works:'.length)}`
    : DEST_LABEL[post._dest];
  const notes = [];
  const addedCount = post._added ?? post.media.length;
  if (!addedCount) {
    notes.push(
      post._dest.startsWith('works:')
        ? '图片已全部收录于该作品海报，未重复入库'
        : '图片已全部重复，未入库',
    );
    if (post._gifs) notes.push(`另有 GIF ${post._gifs} 张按需求剔除`);
  } else {
    if (post._skipped) notes.push(`跳过重复图片 ${post._skipped} 张`);
    if (post._gifs) notes.push(`剔除 GIF ${post._gifs} 张`);
  }
  const title = post.title_zh.replace(/\|/g, '\\|').replace(/\n/g, ' ');
  docLines.push(
    `| ${index + 1} | ${post.date} | ${post.type} | ${title} | ${label} | ${addedCount} | ${notes.join('；')} |`,
  );
}
if (!DRY) writeFileSync(join(root, 'docs/归档清单.md'), `${docLines.join('\n')}\n`, 'utf8');

/* ── 3. 打印归档统计 ─────────────────────────────────────── */
if (DRY) {
  for (const [index, post] of posts.entries()) {
    console.log(
      `${String(index + 1).padStart(2, '0')} ${post.date} ${post.type.padEnd(3)} ` +
        `n=${String(post.media.length).padStart(2, '0')} → ${post._dest.padEnd(24)} ` +
        `[${post._reason}] ${post.title_zh.slice(0, 40)}`,
    );
  }
}
const summary = {};
for (const post of posts) {
  summary[post._dest] = (summary[post._dest] ?? 0) + 1;
}
console.log('归档统计：');
for (const [dest, count] of Object.entries(summary)) console.log(`  ${dest.padEnd(26)} ${count}`);
const totalAdded = posts.reduce((sum, post) => sum + (post._added ?? 0), 0);
const totalSkipped = posts.reduce((sum, post) => sum + (post._skipped ?? 0), 0);
console.log(`媒体项：新增 ${totalAdded}，因与作品重复跳过 ${totalSkipped}`);
