import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const categories = [
  'works',
  'events',
  'magazine',
  'fanmeeting',
  'airport',
  'candid',
  'daily',
];
const tagRegistry = JSON.parse(readFileSync(join(root, 'src/data/tags.json'), 'utf8'));

/** 读取分类 JSON */
function loadCategory(category) {
  const payload = JSON.parse(
    readFileSync(join(root, 'src/content', category, `${category}.json`), 'utf8'),
  );
  return Array.isArray(payload) ? payload : payload.items ?? [];
}

/** 递归统计多语字段覆盖率 */
function collectCoverage(items) {
  const stats = { zh: 0, en: 0, ko: 0, total: 0 };
  const missing = { en: [], ko: [] };

  for (const item of items) {
    const fields =
      item.kind === 'film-tv'
        ? ['title', 'roleName']
        : ['title', 'description'];

    for (const field of fields) {
      const value = item[field];
      if (!value) continue;
      stats.total += 1;
      if (typeof value === 'string') {
        stats.zh += 1;
        missing.en.push(`${item.id} (${field})`);
        missing.ko.push(`${item.id} (${field})`);
        continue;
      }
      for (const lang of ['zh', 'en', 'ko']) {
        if (value[lang]) stats[lang] += 1;
        else if (lang !== 'zh') missing[lang].push(`${item.id} (${field})`);
      }
    }
  }

  return { stats, missing };
}

console.log('────────────────────────────────');
console.log('翻译覆盖率报告');

for (const category of categories) {
  const items = loadCategory(category);
  const { stats, missing } = collectCoverage(items);
  const percent = (count) =>
    stats.total ? `${Math.round((count / stats.total) * 100)}%` : '100%';

  console.log(
    `  ${category.padEnd(11)} zh ${percent(stats.zh)}  en ${percent(stats.en)}  ko ${percent(stats.ko)}`,
  );
  for (const lang of ['en', 'ko']) {
    if (missing[lang].length) {
      console.log(`    缺失 ${lang}：${missing[lang].join('、')}`);
    }
  }
}

const missingTags = Object.entries(tagRegistry).filter(
  ([, labels]) => !labels.en || !labels.ko,
);
console.log(
  missingTags.length
    ? `未翻译标签：${missingTags.map(([slug]) => slug).join('、')}`
    : '标签三语齐全。',
);
console.log('────────────────────────────────');
