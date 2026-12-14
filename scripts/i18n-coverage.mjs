import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const locales = ['zh', 'en', 'ko'];
const defaultLocale = 'zh';
/** 已知多语字段：值为纯字符串时按默认语言回退统计 */
const localizedFields = new Set(['name', 'label', 'title', 'roleName', 'description', 'value']);
/** 非数据字段，不参与覆盖率统计 */
const skippedKeys = new Set(['_comment']);
const categories = [
  'works',
  'events',
  'magazine',
  'fanmeeting',
  'airport',
  'candid',
  'daily',
];

/** 读取根目录下的 JSON 文件 */
function loadJson(relativePath) {
  return JSON.parse(readFileSync(join(root, relativePath), 'utf8'));
}

/** 判断是否为多语对象 */
function isLocalizedObject(value) {
  return Boolean(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).some((key) => locales.includes(key)),
  );
}

/** 取多语文本，缺失时按 zh → en → ko 顺序回退 */
function pickText(value) {
  if (typeof value === 'string') return value;
  if (!isLocalizedObject(value)) return '';
  return locales.map((lang) => value[lang]).find(Boolean) ?? '';
}

/** 创建一个文件的统计容器 */
function createReport(file, section) {
  return { file, section, total: 0, stats: { zh: 0, en: 0, ko: 0 }, missing: [] };
}

/** 记录一个多语字段的覆盖率与缺失语言 */
function recordField(report, path, context, value) {
  report.total += 1;

  if (typeof value === 'string') {
    report.stats[defaultLocale] += 1;
    report.missing.push({
      path,
      context,
      langs: locales.filter((lang) => lang !== defaultLocale),
      fallback: value,
    });
    return;
  }

  for (const lang of locales) {
    if (value?.[lang]) report.stats[lang] += 1;
  }

  const missingLangs = locales.filter((lang) => !value?.[lang]);
  if (missingLangs.length) {
    report.missing.push({ path, context, langs: missingLangs, fallback: pickText(value) });
  }
}

/** 从当前对象提取可用于定位的日期与名称上下文 */
function collectContext(node, context, key) {
  const next = { ...context };
  if (typeof node?.date === 'string') next.date = node.date;

  const title = [node?.title, node?.name, node?.label].map(pickText).find(Boolean);
  if (title) next.title = title;
  // 非多语字段的对象键（如标签 slug）也可作为定位线索
  else if (key && !localizedFields.has(key) && !/^\d+$/.test(key)) next.title = key;

  return next;
}

/** 格式化上下文，便于在报告中直接识别条目 */
function formatContext(context) {
  return [context.date, context.title].filter(Boolean).join(' · ');
}

/** 截断回退值，避免长描述撑破报告输出 */
function shortText(value) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return '（空）';
  return text.length > 80 ? `${text.slice(0, 80)}…` : text;
}

/** 递归扫描 JSON，统计所有多语字段 */
function walk(node, path, context, report) {
  if (Array.isArray(node)) {
    node.forEach((item, index) => walk(item, `${path}[${index}]`, context, report));
    return;
  }
  if (!node || typeof node !== 'object') return;

  if (isLocalizedObject(node)) {
    recordField(report, path, context, node);
    return;
  }

  const nextContext = collectContext(node, context);

  for (const [key, value] of Object.entries(node)) {
    if (skippedKeys.has(key) || value === undefined || value === null) continue;
    const childPath = path ? `${path}.${key}` : key;

    if (localizedFields.has(key) && typeof value === 'string') {
      recordField(report, childPath, nextContext, value);
      continue;
    }

    // 多语对象自身无需再携带字段键作为上下文；普通容器才把键作为线索
    const isPlainObject =
      value && typeof value === 'object' && !Array.isArray(value) && !isLocalizedObject(value);
    const childContext = isPlainObject ? collectContext({}, nextContext, key) : nextContext;
    walk(value, childPath, childContext, report);
  }
}

/** 百分比：无字段时视为 100% */
function percent(count, total) {
  return total ? `${Math.round((count / total) * 100)}%` : '100%';
}

/** 输出单个文件的覆盖率与可直接定位的缺失清单 */
function printReport(report) {
  console.log(`  ${report.section}（${report.file}）`);
  console.log(
    `    zh ${percent(report.stats.zh, report.total)}  ` +
      `en ${percent(report.stats.en, report.total)}  ` +
      `ko ${percent(report.stats.ko, report.total)}  ` +
      `· 共 ${report.total} 个多语字段`,
  );

  if (!report.missing.length) {
    console.log('    ✅ 无缺失');
    return;
  }

  for (const item of report.missing) {
    const context = formatContext(item.context);
    const location = `${report.file} → ${item.path}${context ? `（${context}）` : ''}`;
    console.log(`    · ${location} [缺 ${item.langs.join('/')}]`);
    console.log(`      回退值：${shortText(item.fallback)}`);
  }
}

/** 递归列出某集合目录下的全部数据 JSON（v4.20 年份/类型目录） */
function listCollectionFiles(category) {
  const base = join(root, 'src/content', category);
  if (!existsSync(base)) return [];
  const out = [];
  const walkDir = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walkDir(full);
      else if (entry.isFile() && entry.name.endsWith('.json')) out.push(full);
    }
  };
  walkDir(base);
  return out.sort();
}

const targets = [
  { section: 'profile', file: 'src/data/profile.json' },
  ...categories.map((category) => ({
    section: category,
    file: `src/content/${category}/**`,
  })),
  { section: 'tags', file: 'src/data/tags.json' },
];

const reports = targets.map(({ section, file }) => {
  const report = createReport(file, section);
  if (categories.includes(section)) {
    // 多文件聚合：路径前缀保留年份/类型目录，缺失项可直接定位到具体文件
    for (const full of listCollectionFiles(section)) {
      const id = relative(join(root, 'src/content', section), full)
        .replaceAll('\\', '/')
        .replace(/\.json$/, '');
      walk(loadJson(relative(root, full)), `${id}`, {}, report);
    }
  } else {
    walk(loadJson(file), '', {}, report);
  }
  return report;
});

const total = reports.reduce((sum, report) => sum + report.total, 0);
const totalStats = locales.reduce((stats, lang) => {
  stats[lang] = reports.reduce((sum, report) => sum + report.stats[lang], 0);
  return stats;
}, {});
const missingCount = reports.reduce((sum, report) => sum + report.missing.length, 0);

console.log('────────────────────────────────');
console.log('翻译覆盖率报告（缺失项含文件路径、条目上下文与字段位置）');
for (const report of reports) printReport(report);
console.log(
  `  合计：${total} 个多语字段 · ` +
    `zh ${percent(totalStats.zh, total)}  en ${percent(totalStats.en, total)}  ` +
    `ko ${percent(totalStats.ko, total)} · ` +
    (missingCount ? `缺失 ${missingCount} 处` : '无缺失'),
);
console.log('  说明：纯字符串按 zh 回退统计；_comment 等非数据字段已忽略。');
console.log('────────────────────────────────');
