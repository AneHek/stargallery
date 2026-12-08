# 明星个人光影档案馆（Star Gallery）

纯静态多语言明星影像收藏站：无后端、无数据库、无用户系统。内容以 JSON 文件维护，经构建生成静态 HTML 后部署到 GitHub Pages / Vercel / Netlify 等任意静态托管平台。

- 语言：简体中文（默认，无前缀）、English（`/en/`）、한국어（`/ko/`）
- 分类：作品 `works`、活动 `events`、杂志 `magazine`、粉丝见面会 `fanmeeting`、机场照 `airport`、路人照 `candid`、日常照 `daily`
- 技术：Astro 4（SSG）+ TypeScript strict + 原生 Scoped CSS + 自建轻量 i18n + Zod 校验
- 当前内容以**金智媛**为主。若改用其他明星，请替换 `src/data/profile.json`、`src/content/**/*.json` 与 `public/images/` 下对应资源，再按本文件流程添加内容。

---

## 一、本地搭建

### 1. 环境要求

- Node.js 18.17.1+（推荐 20 LTS）
- npm（项目使用 `package-lock.json`，不要改用 pnpm/yarn）

### 2. 安装与启动

```bash
npm install

# 开发服务器：自动重建静态分片（页面已不依赖），默认 http://localhost:4321
npm run dev

# 构建：先校验数据、重建分片，再输出静态站点到 dist/
npm run build

# 本地预览构建产物
npm run preview
```

### 3. 常用命令

| 命令 | 作用 |
|---|---|
| `npm run dev` | 开发服务器；改 JSON / 组件后热更新 |
| `npm run validate` | 校验日期格式、视频对象、标签注册、本地图片存在、works 必填项、外链协议等 |
| `npm run i18n:report` | 输出三语翻译覆盖率与缺失清单（缺失按回退链处理，不阻塞构建） |
| `npm run check` | Astro / TypeScript 类型检查 |
| `npm run build:chunks` | 生成静态 JSON 分片到 `public/data/`（`dev` / `build` 会自动执行；页面已不再 fetch，产物仅保留兼容） |
| `npm run build` | `validate` + `build:chunks` + `astro build`，产出 `dist/` |
| `npm run preview` | 预览 `dist/` |
| `npm run editor` | 启动本地填写服务，浏览器打开 `http://localhost:4329` |
| `npm run fetch-media` | 把外链图片下载为本地 WebP 并改写 JSON；先加 `-- --dry-run` 可只看预计改动 |
| `npm run migrate` | 把旧版扁平的“四类”数据一次性迁移为显式区块结构（幂等，自动生成 `.bak`） |

### 4. 部署前检查

1. `astro.config.mjs` 中 `site` 为站点域名，`base` 为部署子路径（当前为 `/Wiki/stargallery_geewonii`）；canonical / hreflang 与资源 URL 都依赖它。
2. 执行 `npm run build`，确认 `dist/` 生成成功（当前数据为 28 个 HTML，随内容增长）。
3. 将 `dist/` 整个目录部署到静态托管平台。数据文件里的本地图片路径仍以 `/` 开头，页面渲染时由 `assetPath()` 自动补上 `base`。
4. `public/data/` 下的分片由构建生成，不要手工编辑。当前页面加载不依赖这些文件（卡片已在 HTML 内嵌、按 100vh 逐行解锁），保留仅为兼容旧部署与后续可能的按需加载。
5. GitHub Pages 必须把 `dist/.nojekyll` 放到**发布源的根目录**（例如 `Wiki` 仓库根目录），否则 Jekyll 会忽略 `_astro/` 导致 CSS/JS 404；部署到子目录时同样要复制到站点根目录。

---

## 二、项目结构速览

```
public/
  images/                      本地图片（thumbs/、full/、hero/、icons/、works/、remote/）
  images/placeholder-failed.webp        图片失败占位图（三语）
  images/placeholder-video-failed.webp  视频失败占位图（三语）
  data/                        构建生成的分类分片（勿手改；页面已不 fetch）
  scripts/embed-min.js         Instagram 官方 embed 高度回填脚本（原样放置、勿手改；改动后先跑 node --check）
src/
  data/profile.json            明星信息与首页轮播
  data/tags.json               标签注册表（slug → 三语 label）
  content/<slug>/<slug>.json   7 个分类的内容数据
  i18n/{zh,en,ko}.ts           UI 文案字典
  lib/                         常量、数据读取、多语回退、日期与路径工具
  views/                       页面实现（只写一份）
  pages/                       薄路由壳；[lang]/ 只生成 en / ko
  components/                  页头、抽屉、卡片、弹窗等组件
  scripts/                     原生 TS 交互（筛选、排序、弹窗、视频、懒加载等）
  styles/global.css            全局样式与断点
scripts/                       数据校验、分片构建、迁移、外链本地化脚本
tools/                         本地填写表单与服务
astro.config.mjs               site / base / i18n 配置
```

---

## 三、内容数据

### 3.1 通用规则

- 每个分类 JSON 顶层固定为 `_comment` + `items`；`_comment` 用字符串数组写说明，不要在 JSON 里写 `//` 注释。
- `title` / `description` / `roleName` 等多语字段：可以直接写中文字符串，或写 `{ "zh": "...", "en": "...", "ko": "..." }`；缺失语言按「当前语言 → 中文 → 首个非空值」回退。描述中的 `\n` 会渲染为换行。
- `date` 支持 `YYYY-MM-DD` 与 `YYYY-MM`（如杂志月刊）；排序时 `YYYY-MM` 归一为当月 1 日，展示为「yyyy 年 m 月」。
- 媒体统一走 `media` 数组，至少 1 项：
  - 图片：直接写 URL 字符串，本地路径以 `/` 开头且文件真实存在于 `public/`，或填 `https://` 外链。
  - **Instagram 帖子**：图片位置直接填帖子链接 `https://www.instagram.com/p/<短码>/`（兼容 `/reel/`、`/tv/`），弹窗会自动换成官方 embed（`帖子地址 + embed/`）并裁剪顶部信息栏、自适应高度；卡片首图会跳过它取后面的普通图片。
  - 视频：写对象 `{ "url": "...", "poster": "...", "embed": "...", "duration": "03:25" }`。`url` 是来源页（用于匹配播放器与跳转原始来源），`poster` 是封面，`embed` 是手动指定的播放器地址（优先级最高），`duration` 是卡片角标。
  - `media[0]` 自动作为卡片首图：图片取其 URL，视频取 `poster`；没有 poster 时用失败占位图。不再手填 `thumbnail` / `images` / `embedUrl`。
- `tags` 数组只写 slug，且必须先在 `src/data/tags.json` 注册；否则 `npm run validate` 会报错。
- `sourceUrl` 必须是合法 `http(s)` 地址；平台名由域名自动推导，不再单独存 `platform`。
- 旧结构中的 `id` / `platform` / `type` / `featured` 已移除。

### 3.2 四类：活动 / 杂志 / 粉丝见面会 / 机场照

`events`、`magazine`、`fanmeeting`、`airport` 使用**显式区块**结构：一个区块就是页面上一个「日期 + 标题」分组，标签与描述跟随区块内的每个来源。

文件：`src/content/<分类>/<分类>.json`

```json
{
  "_comment": ["区块只有 date 与 title，其余字段跟随 sources[]"],
  "items": [
    {
      "date": "2024-10-01",
      "title": { "zh": "十月集中活动记录", "en": "October activities", "ko": "10월 활동 기록" },
      "sources": [
        {
          "sourceUrl": "https://weibo.com/xxxx",
          "tags": ["stage"],
          "description": { "zh": "第一行\n第二行" },
          "media": [
            "/images/full/events-01.webp",
            { "url": "https://v.qq.com/x/page/l0553xwn7uo.html", "poster": "/images/thumbs/events-01.webp" }
          ]
        }
      ]
    }
  ]
}
```

| 字段 | 层级 | 必填 | 说明 |
|---|---|---|---|
| `date` | 区块 | 是 | `YYYY-MM-DD` 或 `YYYY-MM` |
| `title` | 区块 | 是 | 多语字段；同区块所有来源共用 |
| `sources[]` | 区块 | 是 | 至少 1 项；一个来源 = 页面上一个框 |
| `sourceUrl` | 来源 | 否 | 弹窗「查看来源」跳转目标 |
| `tags[]` | 来源 | 否 | 标签 slug，须已注册 |
| `description` | 来源 | 否 | 多语描述，`\n` 换行 |
| `media[]` | 来源 | 是 | 至少 1 项；图片字符串或视频对象混排 |

页面上每个来源框只显示 `media[0]`；点击后弹窗展示该来源全部媒体并从信息栏跳来源。

### 3.3 两类：路人照 / 日常照

`candid`、`daily` 使用**扁平条目**结构，没有区块分组。

```json
{
  "_comment": ["扁平条目：date / title / tags / description / sourceUrl / media"],
  "items": [
    {
      "date": "2024-08-10",
      "title": { "zh": "街头路人照", "en": "Street candid", "ko": "길거리 목격샷" },
      "tags": ["private-outfit"],
      "description": { "zh": "街头随拍" },
      "sourceUrl": "https://weibo.com/xxxx",
      "media": [
        "/images/full/candid-01.webp",
        "https://www.instagram.com/p/DgnLHaSE3IB/"
      ]
    }
  ]
}
```

字段与 3.1 的通用规则一致：`date`、`title`、`media` 必填，其余可选。卡片显示本地化日期、标题与首图（上例中首图取第一张本地图片，第二项 IG 帖子链接只在弹窗里生效）。

### 3.4 作品

`src/content/works/works.json` 使用按 `kind` 区分的专用结构，弹窗固定分「海报」「花絮」两组：海报全为图片，花絮可图片与视频混排；花絮为空时不渲染该 tab。

```json
{
  "_comment": ["film-tv 走书脊布局，variety 走网格布局"],
  "items": [
    {
      "kind": "film-tv",
      "date": "2026-10-09",
      "title": { "zh": "Doctor X", "en": "Doctor X", "ko": "닥터 X" },
      "roleName": { "zh": "桂秀晶", "en": "Gye Soo-jung", "ko": "계수정" },
      "tags": ["drama"],
      "description": { "zh": "天才外科医生\n零失败、零妥协" },
      "sourceUrl": "https://...",
      "poster": ["/images/works/filmtv-poster.webp"],
      "behindScenes": [
        "/images/works/bts-01.webp",
        { "url": "https://www.youtube.com/watch?v=xxxx", "poster": "/images/works/bts-02.webp" }
      ],
      "characterPhoto": "/images/works/role.webp",
      "backgroundColor": "#7A1F1F",
      "backgroundImage": "/images/works/bg.webp",
      "spineImage": "/images/works/spine.webp"
    },
    {
      "kind": "variety",
      "date": "2024-01-19",
      "title": { "zh": "大侦探", "en": "The Detective", "ko": "대탐정" },
      "tags": ["variety"],
      "cover": "/images/works/variety.webp",
      "poster": [],
      "behindScenes": [],
      "description": { "zh": "推理综艺" },
      "sourceUrl": "https://..."
    }
  ]
}
```

- `film-tv` 必填：`kind`、`date`、`title`、`roleName`、`characterPhoto`（仅本地）、`poster`（至少 1 张）。
- `variety` 必填：`kind`、`date`、`title`、`cover`（仅本地）。`poster` / `behindScenes` 可为空，两者皆空时点击用 `cover` 兜底展示海报。
- `characterPhoto` / `backgroundImage` / `spineImage` / `cover` 只能是本地 `/images/...`；`poster` / `behindScenes` 可填 https 外链。
- 书脊规则：填 `spineImage` 走直接图，否则用 `characterPhoto` + `backgroundColor` / `backgroundImage` 组合。
- 影视与综艺都可带 `tags` / `description` / `sourceUrl`。

### 3.5 首页个人信息

`src/data/profile.json` 包含：

- `name` / `label`：三语明星名与区块标题，Header、抽屉与首屏大字统一读取这里。
- `heroImages[]`：首页轮播大图，本地或 https 外链；第一张会预加载以保障 LCP。
- `fields[]`：每项 `{ label, value }`，均为三语对象。
- `socialLinks[]`（可选）：每项 `{ "source": "ig", "url": "https://..." }`；`source` 只能是 `ig` / `weibo` / `facebook` / `threads` / `x` / `tiktok`，图标为项目内置资源。

---

## 四、填写与迁移工具

### 4.1 表单填写

两种方式共用同一套校验规则：

1. 直接用浏览器打开 `tools/editor.html`（零依赖）：选分类、填字段，生成 JSON 片段供复制或下载，再粘贴进对应数据文件。
2. `npm run editor`：启动本地服务（默认 `http://localhost:4329`，可用 `EDITOR_PORT` 改端口），提交后校验并原子写回 `src/content/<slug>/<slug>.json`，避免中途失败损坏文件。

表单支持：分类选择、`date`（含 `YYYY-MM`）、三语 `title` / `description`、`tags`、`sourceUrl`、动态增删的 `media` 行（图片地址 / 视频 `url`+`poster`+`embed`+`duration`）；作品分类额外提供 `poster[]` / `behindScenes[]` 与书脊字段。四类表单按「区块 → 来源」两层填写。

### 4.2 旧数据迁移

`npm run migrate` 会把旧版扁平的四类数据按 `date + title` 聚合为显式区块（仅用于一次性迁移），其余分类不动。脚本幂等、迁移前生成 `.bak`，已是新结构则跳过。迁移后不再依赖字符串匹配聚合。

### 4.3 外链本地化（可选）

```bash
npm run fetch-media -- --dry-run   # 仅输出预计改动量，不写文件
npm run fetch-media                # 下载外链图片 → public/images/remote/<hash>.webp 并改写 JSON
```

403 / 防盗链 / 超时的条目保留外链并输出警告清单；改写前自动为每个 JSON 生成 `.bak`（已存在则不覆盖）。这是构建前的一次性操作，产物仍是纯静态站。

---

## 五、页面与交互

### 5.1 分类页

- **排序**：顶部「最新在前 / 最早在前」默认倒序，切换时重排可见卡片本身（四类排分组卡片，两类排扁平卡片），不改数据源下标；排序后回到第一批并立即回到页面顶部（含筛选栏），状态写入 URL hash。相同日期按原顺序保持稳定。
- **筛选与搜索**：标签多选 AND、搜索防抖，与排序共存；筛选生效时一次性展示全部匹配项，并隐藏加载控件与哨兵。
- **四类活动**：按日期 + 标题分区块，区块标题只有日期与名称；区块内来源框只显示首图。分组内部初始严格最多一行，下方「加载更多」按钮**纯点击驱动**，按当前断点列数每次解锁一行，不随滚动展开；全部加载后显示「已加载全部 + 收起」，单行分组不显示任何控件。
- **页面级加载**：四类滚动哨兵每次解锁 2 个分组；路人/日常的卡片在构建时全部内嵌，**首屏只解锁到 100vh 的整行**（实测 2 列 3 行 / 3 列 2 行 / 4 列 3 行），滚动到接近底部时逐行解锁并补一屏缓冲，全部展开后显示「已加载全部」。滚动只负责“视窗内加载哪些内容”，不参与卡片内部展开；筛选生效时不触发解锁，直接展示全部已渲染卡片。
- **路人 / 日常**：无日期分组，CSS Grid 排列（桌面 4 / 平板 3 / 手机 2 列），卡片显示日期、标题与首图，视频带角标。

### 5.2 作品页

影视用书脊横排、综艺用网格；点击进入弹窗，弹窗内切换「海报」「花絮」媒体，信息栏展示标题、日期、角色名、标签、三语描述与来源链接。

### 5.3 弹窗与图片

- 宽屏信息栏在右、窄屏在图下；左右箭头默认半透明、hover 显形；双击媒体进入全屏，关闭时移除 iframe 并退出全屏。
- 描述保留 `\n` 换行，长文本独立滚动。
- **Instagram 帖子内嵌**：`media` 里的图片字段填帖子链接时，弹窗渲染官方 embed（外层 `width: calc(100% - 112px)`＝左右各 44px 切换按钮 + 各 12px 内距，单媒体时 100%；iframe `width:100%; margin-top:-54px` 裁掉顶部信息栏），高度由 `public/scripts/embed-min.js` 监听 `postMessage` 回填；该脚本仅在含弹窗的分类页与作品页加载。
- 图片使用 `data-src` + IntersectionObserver 懒加载，`referrerpolicy="no-referrer"`；容器固定 `aspect-ratio` 防布局抖动；加载失败显示 `public/images/placeholder-failed.webp`（三语「图片加载失败」）。

### 5.4 视频加载

按以下顺序逐级降级：

1. 有 `embed` 直接使用；否则按来源页 `url` 匹配本地播放器规则生成 iframe。已支持 YouTube / Bilibili / Vimeo / 腾讯视频（`https://v.qq.com/x/page/<vid>.html` → `https://v.qq.com/iframe/player.html?vid=<vid>`）。
2. 规则匹配失败且有 `poster` 时，先显示封面，点击后再尝试播放。
3. 用 `<video src="url">` 直接尝试加载。
4. 全部失败时只显示 `public/images/placeholder-video-failed.webp`（三语「视频加载失败，请查看原始来源」），不再渲染额外文字或跳转按钮。

未匹配域名的地址静默进入第 2 步，不会报错。

### 5.5 首页

首页个人信息内容区只定义滚动条样式，滚动由浏览器原生处理：内容未溢出时滚轮继续滚动整页，不会在信息区被截断。

---

## 六、新增一种语言

以新增日语 `ja` 为例（中文仍为默认、无前缀；其他语言使用 `/ja/` 前缀）：

1. `astro.config.mjs` 的 `i18n.locales` 加入 `'ja'`。
2. `src/lib/constants.ts`：`LOCALES`、`NON_DEFAULT_LOCALES` 加入 `'ja'`；`CATEGORY_META` 每个分类的 `label` 与 `PLATFORM_LABEL` 每个平台的 label 增加 `ja`。
3. 复制 `src/i18n/zh.ts` 为 `src/i18n/ja.ts` 并逐条翻译；在 `src/i18n/index.ts` 导入并加入 `dicts`。各字典结构必须一致。
4. `src/lib/paths.ts` 中 `LANG_PREFIX` 正则改为 `/^\/(en|ko|ja)(?=\/|$)/`。
5. `src/lib/date.ts` 的 `LOCALE_MAP` 增加 `ja: 'ja-JP'`，年月后缀映射增加 `ja`。
6. 按需在 `src/styles/global.css` 增加 `html[lang='ja']` 的字体栈与 `--line-height-base`。
7. `src/data/tags.json` 每个标签增加 `ja` 显示名；`src/data/profile.json` 的 `name` / `label` / `fields[].label` / `fields[].value` 增加 `ja`。
8. `src/content/config.ts` 的 `localizedString` 增加 `ja: z.string().optional()`，否则 Zod 会剥离新增字段。
9. `src/content/**/*.json` 的 `title` / `description` / `roleName` 逐步补 `ja`，未补字段自动回退中文。
10. `scripts/i18n-coverage.mjs` 与 `scripts/validate-data.mjs` 的语言循环按需加入 `'ja'`。
11. `src/pages/[lang]/**/*.astro` 中的 `as 'en' | 'ko'` 改为包含 `'ja'`（推荐直接用 `as Locale`）。`getStaticPaths()` 已读取 `NON_DEFAULT_LOCALES`，无需新建页面文件。
12. 验证：`npm run check && npm run i18n:report && npm run validate && npm run build`。

`LangSwitcher`、`SeoHead`、`Base.astro`、`404.astro` 会依据 `LOCALES` 自动生成语言入口与 hreflang。

---

## 七、新增一个分类

以新增通用时间线分类 `interview`（采访）为例，沿用「日期分组 + 首图卡」布局时可直接复用 `CategoryView`：

1. 确定 slug（仅小写字母 / 数字 / 连字符），确定后不要更改。
2. 新建 `src/content/interview/interview.json`，顶层为 `_comment` + `items`。用区块结构就复制 `src/content/events/events.json`，用扁平结构就复制 `src/content/candid/candid.json`。
3. `src/content/config.ts` 的 `collections` 加入：
   ```ts
   interview: defineCollection({ type: 'data', schema: blockListSchema }),
   ```
   扁平结构则用 `flatListSchema`。
4. `src/lib/constants.ts`：`CATEGORIES` 加入 `'interview'`；复用时间线布局时 `TIMELINE_CATEGORIES` 也要加入；`CATEGORY_META` 增加图标与三语名称。
5. 新增 `public/images/icons/interview.svg`（24×24 线性 SVG）。
6. `src/i18n/zh.ts` / `en.ts` / `ko.ts` 的 `nav` 段增加 `interview` 翻译。
7. 路由薄壳：新建 `src/pages/interview/index.astro` 与 `src/pages/[lang]/interview/index.astro`，复制 `events` 对应文件并把 `category` 改为 `'interview'`，`getStaticPaths()` 保持使用 `NON_DEFAULT_LOCALES`。
8. 同步脚本中的分类清单：`scripts/validate-data.mjs`、`scripts/i18n-coverage.mjs`、`scripts/build-chunks.mjs`（加入 `blockCategories` 或 `flatCategories`）、`tools/editor-server.mjs` 的 `CATEGORIES`。
9. 若不能使用时间线布局，则新建 `src/views/InterviewView.astro` 并让路由薄壳指向它。
10. 验证：`npm run check && npm run validate && npm run build`，确认 `dist/interview/`、`dist/en/interview/`、`dist/ko/interview/` 均已生成。

作品 `works` 使用独立的书脊 + 综艺布局与 schema；新增类似「专用布局」分类时请同时参考 `src/content/config.ts` 的 `worksSchema` 与 `src/views/WorksView.astro`。

---

## 八、注意事项

- **不要新增单条内容详情页**：单条内容通过弹窗查看，作品详情也是弹窗。
- **UI 文案统一走多语字典**：改按钮 / 提示语请同步修改所有语言字典，各字典结构必须一致。
- **分类 slug 确定后不要更改**：新增内容放进已有分类；新增分类见第七节。
- **路径约定**：所有 `public/` 资源在页面渲染时都必须经 `assetPath()` 加 `base` 前缀；数据文件里仍写以 `/` 开头的路径。
- **性能预算**：单页 HTML ≤80KB、内嵌数据 JSON ≤40KB、首屏 JS ≤18KB（gzip）；正文不引入 Web Font，仅书名使用 1 个自托管子集字体。
- **验收命令**：内容改动后至少执行 `npm run check`、`npm run validate`、`npm run build`，全部通过再部署。

本文件涵盖日常新增内容、翻译补全、分类扩展与部署所需的全部信息；字段定义与交互规则均以本文件为准。
