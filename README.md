# 明星个人光影档案馆（Star Gallery）

纯静态多语言明星影像收藏站：无后端、无数据库、无用户系统。内容以 JSON 文件维护，通过 `npm run build` 生成静态 HTML 后部署到 GitHub Pages / Vercel / Netlify 等任意静态托管平台。

- 语言：简体中文（默认，无前缀）、English（`/en/`）、한국어（`/ko/`）
- 分类：作品 `works`、活动 `events`、杂志 `magazine`、粉丝见面会 `fanmeeting`、机场照 `airport`、路人照 `candid`、日常照 `daily`
- 技术：Astro 4（SSG）+ TypeScript strict + 原生 Scoped CSS + 自建轻量 i18n + Zod 校验

> 本仓库内容将基于**金智媛**持续添加。若需改成其他明星，请自行删除现有金智媛相关内容（`src/data/profile.json` 中的个人信息与轮播图、`src/content/**/*.json` 中的数据条目，以及 `public/images/` 下对应图片），再按本 README 的流程添加新内容。

---

## 一、本地搭建

### 1. 环境要求

- Node.js 18.17.1+（推荐 20 LTS）
- npm（项目使用 `package-lock.json`，不要改用 pnpm/yarn）

### 2. 安装与启动

```bash
# 安装依赖
npm install

# 启动开发服务器（默认 http://localhost:4321）
npm run dev

# 构建（会先执行数据校验，输出到 dist/）
npm run build

# 本地预览构建产物
npm run preview
```

### 3. 常用命令

| 命令 | 作用 |
|---|---|
| `npm run dev` | 开发服务器，改 JSON / 组件后热更新 |
| `npm run validate` | 校验数据：id 唯一、标签已注册、本地图片存在、works 必填字段、视频来源等 |
| `npm run i18n:report` | 输出三语翻译覆盖率与缺失清单 |
| `npm run check` | Astro / TypeScript 类型检查 |
| `npm run build` | `validate` + `astro build`，产出 `dist/` |
| `npm run preview` | 预览 `dist/` |

### 4. 部署前检查

1. `astro.config.mjs` 中 `site` 为站点域名、`base` 为部署子路径（当前为 `/Wiki/stargallery_geewonii`），用于生成 canonical / hreflang 与资源 URL。
2. 执行 `npm run build`，确认 `dist/` 生成成功（预期 27 个内容页 + 1 个 404 页 = 28 个 HTML）。
3. 将 `dist/` 整个目录部署到静态托管平台；图片与字体路径由 `assetPath()` 自动补上 `base`，数据文件中的 `/images/...` 保持以 `/` 开头即可。
4. GitHub Pages 必须把 `dist/.nojekyll` 放到**发布源的根目录**（例如 `Wiki` 仓库根目录），否则 Jekyll 会忽略 `_astro/` 导致 CSS/JS 404；若部署到子目录，`dist/.nojekyll` 也需复制到站点根目录。

---

## 二、项目结构速览

```
public/images/                 本地图片资源（thumbs/ 缩略图，full/ 大图，icons/ 分类图标）
src/data/                      profile.json（明星信息/首页）与 tags.json（标签注册表）
src/content/<slug>/<slug>.json 7 个分类的内容数据（Astro Content Collections）
src/i18n/{zh,en,ko}.ts         UI 文案字典
src/lib/                       常量、数据读取、多语回退、日期与路径工具
src/views/                     真正的页面实现（只写一份）
src/pages/                     薄路由壳；[lang]/ 只生成 en / ko
src/components/                页头、抽屉、卡片、弹窗等组件
src/scripts/                   原生 JS 交互（轮播、筛选、弹窗、懒加载等）
scripts/                       数据校验与翻译覆盖率脚本
```

---

## 三、添加新内容

### 步骤 1：准备图片

- 本地图片放在 `public/` 下，路径以 `/` 开头，例如 `/images/thumbs/xxx.webp`、`/images/full/xxx-01.webp`。
- 推荐 WebP：缩略图 ≤400px / ≤30KB，大图 ≤1200px / ≤200KB。
- 部分字段允许直接使用 `https://` 外链，外链字段无需放本地文件；`http://` 和非 `/` 开头的相对路径一律不合法。

| 字段 | 所在文件 | 本地路径 | https 外链 |
|---|---|---|---|
| `thumbnail` | 6 个分类 JSON | 支持 | 支持 |
| `images[]` | 6 个分类 JSON | 支持 | 支持 |
| `poster[]` | `works.json` (film-tv) | 支持 | 支持 |
| `behindScenes[]` | `works.json` (film-tv) | 支持 | 支持 |
| `heroImages[]` | `profile.json` | 支持 | 支持 |
| `characterPhoto` | `works.json` (film-tv) | 支持 | **不支持** |
| `cover` | `works.json` (variety) | 支持 | **不支持** |

### 步骤 2：注册新标签（如需要）

在 `src/data/tags.json` 中按 `slug → 三语 label` 追加，slug 一旦确定不要随意更改：

```json
"baseball-cap": { "zh": "棒球帽", "en": "Baseball Cap", "ko": "야구모자" }
```

内容 JSON 的 `tags` 数组只写 slug。未注册的 slug 会在 `npm run validate` 阶段报错。

### 步骤 3：编辑对应分类 JSON

文件位置：`src/content/<分类slug>/<分类slug>.json`。顶层结构固定为 `_comment` + `items`；`_comment` 用字符串数组逐行书写说明，不要在 JSON 中写 `//` 注释。

#### 普通分类（events / magazine / fanmeeting / airport / candid / daily 共用）

```json
{
  "_comment": [
    "字段说明：thumbnail/images[] 可本地或 https 外链；tags[] 须在 tags.json 注册"
  ],
  "items": [
    {
      "id": "candid-20250115-street",
      "title": { "zh": "街头路人照", "en": "Street candid", "ko": "길거리 목격샷" },
      "date": "2025-01-15",
      "platform": "weibo",
      "type": "image",
      "thumbnail": "/images/thumbs/candid-20250115.webp",
      "images": ["/images/full/candid-20250115-01.webp"],
      "tags": ["private-outfit"],
      "description": { "zh": "街头随拍" },
      "sourceUrl": "https://weibo.com/xxxx",
      "featured": false
    }
  ]
}
```

字段规则：

| 字段 | 说明 |
|---|---|
| `id` | 全局唯一，仅小写字母 / 数字 / 连字符，如 `candid-20250115-street` |
| `title` | 多语字符串：可直接写中文字符串，或 `{ "zh": "...", "en": "...", "ko": "..." }` |
| `date` | `YYYY-MM-DD`，用于排序与年月分组 |
| `platform` | `bilibili` / `weibo` / `douyin` / `youtube` / `other` |
| `type` | `image` 或 `video` |
| `thumbnail` | 列表缩略图，本地路径或 https 外链 |
| `images` | `type=image` 必填，数组，至少 1 张，本地路径或 https 外链 |
| `embedUrl` | `type=video` 的可嵌入播放器地址（`embedUrl` 与 `sourceUrl` 至少有一个） |
| `duration` | 视频时长，如 `"03:25"` |
| `tags` | 标签 slug 数组，须在 `tags.json` 注册 |
| `description` / `sourceUrl` / `featured` | 可选：描述（多语）、原始链接、是否精选 |

#### 作品（`src/content/works/works.json`）

作品有专用结构，按 `kind` 二选一，`poster` 是数组、可放多张海报：

```json
{
  "_comment": [
    "kind=film-tv: characterPhoto 仅本地；poster[]/behindScenes[] 可本地或 https 外链",
    "kind=variety: cover 仅本地"
  ],
  "items": [
    {
      "id": "works-changfengdu",
      "kind": "film-tv",
      "title": { "zh": "长风渡", "en": "Melody of Golden Age", "ko": "장풍도" },
      "roleName": { "zh": "顾九思", "en": "Gu Jiusi", "ko": "구구사" },
      "characterPhoto": "/images/works/changfengdu-role.webp",
      "poster": [
        "/images/works/changfengdu-poster-01.webp",
        "https://example.com/poster-02.webp"
      ],
      "behindScenes": ["/images/works/changfengdu-bts-01.webp"],
      "date": "2023-06-15"
    },
    {
      "id": "works-variety-datang",
      "kind": "variety",
      "title": { "zh": "大侦探", "en": "The Detective", "ko": "대탐정" },
      "cover": "/images/works/variety-datang.webp",
      "date": "2024-01-19"
    }
  ]
}
```

- `film-tv` 必填：`title`、`roleName`、`characterPhoto`（仅本地）、`poster[]`；`behindScenes[]` 为空时弹窗不显示「花絮」分页。
- `variety` 必填：`title`、`cover`（仅本地）。

### 步骤 4：修改首页信息（如需要）

首页明星名、区块标题、首屏轮播与个人信息来自 `src/data/profile.json`，其中 `name`、`label`、各字段均为三语；`heroImages[]` 可本地或 https 外链。i18n 字典中不再维护明星名。

### 步骤 5：补全翻译并校验

多语字段的回退链为：当前语言 → 中文 → 首个非空值。因此可以先只写中文，之后逐步补齐：

```bash
npm run i18n:report   # 查看 en / ko 缺失清单
npm run validate      # 校验 id、标签、图片、works 必填项等
npm run dev           # 浏览器确认展示与筛选效果
npm run build         # 最终构建
```

### 步骤 6：部署

提交代码后由 CI/CD 或手动部署 `dist/` 即可；纯静态站点不需要运行任何服务进程。

---

## 四、新增一种语言

以新增日语 `ja` 为例（中文仍为默认语言、无前缀；其他语言使用 `/ja/` 前缀）：

1. **路由配置**：`astro.config.mjs` 的 `i18n.locales` 加入 `'ja'`。
2. **语言常量**：`src/lib/constants.ts`
   - `LOCALES` 加入 `'ja'`；`NON_DEFAULT_LOCALES` 加入 `'ja'`。
   - `CATEGORY_META` 每个分类的 `label` 增加 `ja`；`PLATFORM_LABEL` 每个平台的 label 增加 `ja`。
3. **UI 字典**：复制 `src/i18n/zh.ts`（或 `en.ts`）为 `src/i18n/ja.ts` 并逐条翻译；在 `src/i18n/index.ts` 中导入 `ja` 并加入 `dicts`。各字典结构必须一致，TypeScript 会强制检查。
4. **路径识别**：`src/lib/paths.ts` 中 `LANG_PREFIX` 正则改为 `/^\/(en|ko|ja)(?=\/|$)/`，否则语言前缀无法正确剥离。
5. **日期本地化**：`src/lib/date.ts` 的 `LOCALE_MAP` 增加 `ja: 'ja-JP'`；`formatYear()` / `formatMonth()` 的后缀映射增加 `ja`（如 `ja: '年'` / `ja: '月'`）。
6. **字体与行高**：按需在 `src/styles/global.css` 增加 `html[lang='ja']` 的字体栈与 `--line-height-base`。
7. **标签注册表**：`src/data/tags.json` 中每个标签增加 `ja` 的显示名。
8. **明星信息**：`src/data/profile.json` 中 `name`、`label`、`fields[].label`、`fields[].value` 增加 `ja`。
9. **内容 Schema**：`src/content/config.ts` 的 `localizedString` 增加 `ja: z.string().optional()`，否则 Zod 会剥离新增语言字段。
10. **内容数据**：`src/content/**/*.json` 的 `title`、`description`、`roleName` 逐步补 `ja`；未补字段自动回退中文，不会空白。
11. **校验脚本**：
    - `scripts/i18n-coverage.mjs` 的多语统计与标签检查循环加入 `'ja'`。
    - `scripts/validate-data.mjs` 的 `checkTranslation()` 按需增加 `ja` 缺失提示。
12. **薄路由壳类型**：`src/pages/[lang]/**/*.astro` 中的 `as 'en' | 'ko'` 改为包含 `'ja'`（推荐直接使用 `as Locale`）。`getStaticPaths()` 已读取 `NON_DEFAULT_LOCALES`，无需新建页面文件。
13. **验证**：`npm run check && npm run i18n:report && npm run validate && npm run build`。

`LangSwitcher`、`SeoHead`、`Base.astro`、`404.astro` 会依据 `LOCALES` 自动生成语言入口与 hreflang，不需要逐个改。

---

## 五、新增一个分类

以新增通用时间线分类 `interview`（采访）为例。若新分类沿用「日期分组 + 单行媒体列表」布局，可直接复用 `CategoryView`，无需另写页面实现。

1. **确定 slug**：仅使用小写字母 / 数字 / 连字符，确定后不要更改。
2. **内容数据**：新建 `src/content/interview/interview.json`，顶层为 `_comment` + `items`，结构可复制 `src/content/events/events.json`，按第三节的字段规则填写。
3. **Content Collection**：`src/content/config.ts` 的 `collections` 加入：
   ```ts
   interview: defineCollection({ type: 'data', schema: listSchema }),
   ```
4. **常量与元数据**：`src/lib/constants.ts`
   - `CATEGORIES` 加入 `'interview'`（抽屉导航会自动出现该项）。
   - `TIMELINE_CATEGORIES` 加入 `'interview'`（复用时间线布局时必须）。
   - `CATEGORY_META` 增加 `interview` 的 `icon` 与三语 `label`。
5. **分类图标**：新增 `public/images/icons/interview.svg`（24×24 线性 SVG）。
6. **导航文案**：`src/i18n/zh.ts`、`en.ts`、`ko.ts`（以及后续新增语言字典）的 `nav` 段增加 `interview` 的翻译。
7. **路由薄壳**：
   - 新建 `src/pages/interview/index.astro`，复制 `events/index.astro`，将 `category` 改为 `'interview' as const`，`lang` 保持 `'zh'`。
   - 新建 `src/pages/[lang]/interview/index.astro`，复制对应文件并改 `category`；`getStaticPaths()` 仍使用 `NON_DEFAULT_LOCALES`。
8. **校验脚本**：`scripts/validate-data.mjs` 与 `scripts/i18n-coverage.mjs` 顶部的 `categories` 数组都加入 `'interview'`。
9. **特殊情况**：若新分类不能使用时间线布局，则新建 `src/views/InterviewView.astro`，并把上述两个路由薄壳指向它。
10. **验证**：`npm run check && npm run validate && npm run build`，确认 `dist/interview/`、`dist/en/interview/`、`dist/ko/interview/` 均已生成。

> 作品 `works` 使用独立的书脊 + 综艺布局与 schema，新增类似「专用布局」分类时请同时参考 `src/content/config.ts` 中的 `worksSchema` 与 `src/views/WorksView.astro`。

---

## 六、注意事项

- **不要新增单条内容详情页**：单条内容通过弹窗查看，作品详情也是弹窗。
- **结构化修改需先同步约束**：涉及架构、路由、视觉风格变更时，先在团队内部同步技术约束，再改代码。
- **UI 文案统一走 i18n**：改按钮 / 提示语请同步修改所有语言字典（如 `src/i18n/zh.ts`、`en.ts`、`ko.ts`），各字典结构必须一致。
- **分类 slug 确定后不要更改**：新增内容放进已有分类；新增分类见第五节。
- **性能预算**：单页 HTML ≤80KB、内嵌数据 JSON ≤40KB、首屏 JS ≤18KB（gzip）；正文不引入 Web Font，仅书名使用 1 个自托管子集字体。

本 README 已涵盖日常新增内容与翻译补全所需的全部信息；字段定义、交互规则与维护流程均以本文件为准。
