/**
 * 数据迁移脚本（v6）：
 *
 * 四类（events/magazine/fanmeeting/airport）：
 *   v5 扁平条目 { date, title, tags, description, sourceUrl, media }
 *     → v6 显式区块 { date, title, sources: [{ sourceUrl, tags, description, media }] }
 *   聚合键：date + title（仅用于一次性迁移；迁移后区块即一等公民，不再依赖字符串匹配）。
 *   每个来源自带 sourceUrl / tags / description / media —— 描述与标签跟随来源。
 *
 * 两类（candid/daily）：保持 v5 扁平结构，不动。
 * 作品（works）：不动。
 *
 * 特性：幂等（已是区块结构则跳过）、迁移前生成 .bak（若不存在）、更新 _comment。
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const blockCategories = ['events', 'magazine', 'fanmeeting', 'airport'];

const blockComment = [
  '字段说明（v6 · 显式区块）：',
  '  date            日期 YYYY-MM-DD 或 YYYY-MM，用于排序；区块只有日期与标题',
  '  title           标题：字符串视为中文，或 {zh,en,ko} 三语对象（可只填部分语言，缺失回退中文）',
  '  sources[]       来源数组（至少 1 项）：一个来源一个框',
  '    sourceUrl     原始来源链接 http(s)，弹窗「查看来源」跳转目标；平台名由域名推导',
  '    tags[]        标签 slug 数组，须在 src/data/tags.json 注册；跟随来源，可省略',
  '    description   描述：字符串或 {zh,en,ko} 三语对象，\\n 渲染为换行；跟随来源，可省略',
  '    media[]       媒体数组（至少 1 项）：字符串即图片直链；视频写对象 {url,poster,embed,duration}',
  '                  url=来源页（规则匹配 ID + 跳来源），poster=封面，embed=手动播放器（优先），duration=时长',
  '  首图推导：来源 media[0]（视频取 poster）；同区块多来源按数组原顺序展示，点击框看该来源全部媒体',
  '外链规则：媒体字段可填 https 外链；本地路径必须以 / 开头且文件真实存在于 public/ 下。'
];

function isBlock(payload) {
  return payload.items.every((it) => Array.isArray(it.sources));
}

/** 扁平条目 → 来源 */
function toSource(item) {
  const src = {};
  if (item.sourceUrl) src.sourceUrl = item.sourceUrl;
  src.tags = item.tags ?? [];
  if (item.description) src.description = item.description;
  src.media = item.media;
  return src;
}

/** 把 v5 扁平条目按 date+title 聚合为 v6 区块 */
function toBlocks(items) {
  const map = new Map();
  const order = [];
  for (const item of items) {
    // 标题序列化作为聚合键的一部分（对象按 JSON 稳定键序比较）
    const titleKey = typeof item.title === 'string' ? item.title : JSON.stringify(item.title);
    const key = `${item.date}|${titleKey}`;
    if (!map.has(key)) {
      map.set(key, { date: item.date, title: item.title, sources: [] });
      order.push(key);
    }
    map.get(key).sources.push(toSource(item));
  }
  return order.map((key) => map.get(key));
}

function migrate(category) {
  const path = join(root, 'src/content', category, `${category}.json`);
  const raw = readFileSync(path, 'utf8');
  const payload = JSON.parse(raw);
  if (!Array.isArray(payload.items)) throw new Error(`${category}.json 缺少 items`);

  if (isBlock(payload)) {
    console.log(`⏭  ${category}：已是 v6 区块结构，跳过（${payload.items.length} 个区块）`);
    return 0;
  }

  // 迁移前备份（保留最初的 v4 快照；若已有 .bak 则另存 .v5.bak）
  const bak = `${path}.bak`;
  if (!existsSync(bak)) {
    writeFileSync(bak, raw, 'utf8');
  } else {
    const v5bak = `${path}.v5.bak`;
    if (!existsSync(v5bak)) writeFileSync(v5bak, raw, 'utf8');
  }

  const blocks = toBlocks(payload.items);
  const out = { _comment: blockComment, items: blocks };
  writeFileSync(path, `${JSON.stringify(out, null, 2)}\n`, 'utf8');
  const sourceCount = blocks.reduce((n, b) => n + b.sources.length, 0);
  console.log(`✅ ${category}：${payload.items.length} 条扁平 → ${blocks.length} 个区块 / ${sourceCount} 个来源`);
  return blocks.length;
}

let totalBlocks = 0;
for (const category of blockCategories) {
  totalBlocks += migrate(category);
}
console.log(`\nv6 迁移完成：${totalBlocks} 个区块（幂等：重复执行不会二次聚合）。两类日常与作品未改动。`);
