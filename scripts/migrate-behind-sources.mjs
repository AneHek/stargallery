#!/usr/bin/env node
/**
 * 花絮数据迁移：behindScenes[]（扁平媒体数组）→ behindSources[]（按原帖分组，一来源一卡）。
 *
 * 用法：node scripts/migrate-behind-sources.mjs
 *
 * 规则（规范 §6.2.5.9 / C8）：
 * 1. 以 docs/highzium_post_sum.json 为出处索引（只读），按媒体 URL 归组；
 *    视频对象的 url 是原帖页面地址，因此同时以「帖子 url → 帖子」兜底匹配。
 * 2. 命中帖子 → 归入该帖子来源：date/title{zh,ko}/description{zh,ko}/sourceUrl 取自帖子；
 *    英文不伪造（缺省时由 pickText 回退中文）。
 * 3. 未命中 → 汇总为一条兜底来源「花絮合集」，不得丢弃任何媒体。
 * 4. 来源按 date 倒序，无日期排最后；媒体保持原数组顺序。
 * 5. 逐部对账来源数/媒体数，任何一部新旧媒体数不等即退出且不写回。
 * 6. 幂等：已无 behindScenes 时直接退出。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const worksPath = join(root, 'src/content/works/works.json');
const postsPath = join(root, 'docs/highzium_post_sum.json');

/** 兜底来源标题（三语齐全，不伪造英文） */
const FALLBACK_TITLE = {
  zh: '花絮合集',
  en: 'All behind-the-scenes',
  ko: '비하인드 모음',
};

const works = JSON.parse(readFileSync(worksPath, 'utf8'));
const posts = JSON.parse(readFileSync(postsPath, 'utf8'));

const pending = works.items.filter((item) => Array.isArray(item.behindScenes));
if (pending.length === 0) {
  console.log('无需迁移：works.json 已无 behindScenes 字段。');
  process.exit(0);
}

/* ── 建立出处索引 ─────────────────────────────────────────────── */

const mediaIndex = new Map(); // 媒体 URL → 帖子
const postUrlIndex = new Map(); // 原帖 URL → 帖子

for (const post of posts) {
  for (const media of post.media ?? []) {
    const url = typeof media === 'string' ? media : media?.url;
    if (url && !mediaIndex.has(url)) mediaIndex.set(url, post);
  }
  if (post.url && !postUrlIndex.has(post.url)) postUrlIndex.set(post.url, post);
}

/** 取媒体项的匹配键：图片为字符串本身，视频为对象 url（原帖页） */
function mediaKey(media) {
  return typeof media === 'string' ? media : media?.url;
}

/** 构造多语对象，空字符串不写（避免空 zh/ko 键） */
function localized(zh, ko) {
  const value = {};
  if (typeof zh === 'string' && zh.trim()) value.zh = zh;
  if (typeof ko === 'string' && ko.trim()) value.ko = ko;
  return value;
}

function workLabel(item) {
  return item.title?.en || item.title?.zh || item.slug;
}

/* ── 逐部迁移 + 对账 ─────────────────────────────────────────── */

const rows = [];
let mismatch = 0;

for (const item of works.items) {
  const oldMedia = Array.isArray(item.behindScenes) ? item.behindScenes : [];

  if (oldMedia.length === 0) {
    rows.push({ label: workLabel(item), sourceCount: 0, newCount: 0, oldCount: 0 });
    continue;
  }

  /** @type {Map<object, unknown[]>} 帖子对象 → 该帖媒体（保持原数组顺序） */
  const grouped = new Map();
  /** @type {unknown[]} */
  const fallbackMedia = [];

  for (const media of oldMedia) {
    const key = mediaKey(media);
    const post = key ? mediaIndex.get(key) ?? postUrlIndex.get(key) : undefined;
    if (post) {
      if (!grouped.has(post)) grouped.set(post, []);
      grouped.get(post).push(media);
    } else {
      fallbackMedia.push(media);
    }
  }

  const sources = [...grouped.entries()].map(([post, media]) => {
    const source = {
      date: post.date,
      title: localized(post.title_zh, post.title),
    };
    const description = localized(post.description_zh, post.description);
    if (Object.keys(description).length > 0) source.description = description;
    if (post.url) source.sourceUrl = post.url;
    source.media = media;
    return source;
  });

  if (fallbackMedia.length > 0) {
    sources.push({ title: { ...FALLBACK_TITLE }, media: fallbackMedia });
  }

  // 日期倒序，无日期排最后；sort 稳定，同日保持原帖出现顺序
  sources.sort((a, b) => {
    if (!a.date && !b.date) return 0;
    if (!a.date) return 1;
    if (!b.date) return -1;
    return b.date.localeCompare(a.date);
  });

  // 就地替换字段，保持其它字段顺序不变
  const rebuilt = {};
  for (const [key, value] of Object.entries(item)) {
    if (key === 'behindScenes') rebuilt.behindSources = sources;
    else rebuilt[key] = value;
  }
  for (const key of Object.keys(item)) delete item[key];
  Object.assign(item, rebuilt);

  const newCount = sources.reduce((sum, source) => sum + source.media.length, 0);
  if (newCount !== oldMedia.length) mismatch += 1;
  rows.push({ label: workLabel(item), sourceCount: sources.length, newCount, oldCount: oldMedia.length });
}

/* ── 打印对账表 ─────────────────────────────────────────────── */

const header = ['作品', '来源数', '媒体数(新)', '媒体数(旧)', '一致?'];
const table = rows.map((row) => [
  row.label,
  String(row.sourceCount),
  String(row.newCount),
  String(row.oldCount),
  row.newCount === row.oldCount ? '✅' : '❌',
]);

// 简易列宽：CJK 视觉宽度按 2 计，保证终端对齐
function displayWidth(text) {
  let width = 0;
  for (const char of text) width += /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(char) ? 2 : 1;
  return width;
}

function pad(text, width) {
  return text + ' '.repeat(Math.max(0, width - displayWidth(text)));
}

const widths = header.map((title, column) =>
  Math.max(displayWidth(title), ...table.map((row) => displayWidth(row[column]))),
);

const line = (cells) => cells.map((cell, column) => pad(cell, widths[column])).join(' | ');

console.log(line(header));
console.log(widths.map((width) => '-'.repeat(width)).join('-+-'));
table.forEach((row) => console.log(line(row)));

if (mismatch > 0) {
  console.error(`\n❌ 对账失败：${mismatch} 部作品的媒体数不一致，未写回 works.json。`);
  process.exit(1);
}

writeFileSync(worksPath, JSON.stringify(works, null, 2) + '\n', 'utf8');
console.log(`\n✅ 已迁移 ${pending.length} 部作品，全部对账一致，已写回 works.json。`);
