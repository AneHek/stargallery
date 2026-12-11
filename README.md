# 明星个人光影档案馆（Star Gallery）

纯静态多语言明星影像收藏站：无后端、无数据库、无用户系统。内容以 JSON 文件维护，构建时预生成静态 HTML，可直接部署到 GitHub Pages / Vercel / Netlify 等任意静态托管平台。

- 语言：简体中文（默认，无前缀）、English（`/en/`）、한국어（`/ko/`）
- 分类：作品 `works`、活动 `events`、杂志 `magazine`、粉丝见面会 `fanmeeting`、机场照 `airport`、路人照 `candid`、日常照 `daily`
- 页面规模：**97 个 HTML**＝9 个固定页 × 3 语言 + 作品详情 23 × 3 + 1 个 404
- 技术：Astro 4（SSG）+ TypeScript + 原生 Scoped CSS + 自建轻量 i18n + Zod 内容校验
- 当前内容以**金智媛**为主。改用其他明星时，替换 `src/data/profile.json`、`src/content/**/*.json` 与 `public/images/` 下对应资源即可。

---

## 一、文档索引

| 文档 | 作用 |
|---|---|
| `docs/页面设计与交互规范-v3.0.md`（**v3.2**） | 页面怎么长、怎么交互、什么状态、怎么验收；设计变更先改它 |
| `docs/技术选型方案文档.md`（**v4.18**） | 技术约束：框架、数据 schema、i18n 架构、性能预算；与规范冲突时以它为准 |
| `docs/修改记录.md`（**v19**） | 历次变更的问题 / 原因 / 修复三段式记录 |
| `docs/规范v3.0-实施清单.md` | 规范 §12 的逐项执行回填（含验证输出） |
| `docs/作品详情页v2_{桌面版,移动版}UI稿.html` | 作品详情页的视觉意图稿（尺寸以规范 §6.2.5 为准） |
| `docs/页面设计与交互文档-v2.4-已过期.md`、`docs/执行方案-v5至v13-已过期.md`、`docs/数据结构与展示重构方案-已过期.md` | 历史归档，**不得作为实现依据** |

> `docs/` 已被 `.gitignore` 排除，只在本机维护，不进提交。`AGENTS.md` 约定：设计讨论归档到 `docs/`，改架构前先改技术文档。

---

## 二、本地搭建

### 2.1 环境要求

- Node.js 18.17.1+（推荐 20 LTS）
- npm（项目使用 `package-lock.json`，不要改用 pnpm / yarn）

### 2.2 安装与启动

```bash
npm install

npm run dev       # 开发服务器（默认 http://localhost:4321）
npm run build     # 校验数据 + 重建分片 + 输出静态站点到 dist/
npm run preview   # 预览 dist/ 产物
```

### 2.3 常用命令

| 命令 | 作用 |
|---|---|
| `npm run dev` | 开发服务器；改 JSON / 组件后热更新 |
| `npm run validate` | 校验日期、视频对象、图片存在性、works 必填项（`slug` 唯一、`watchLinks` 平台枚举、`tags` 三语格式）、外链协议等 |
| `npm run check` | Astro / TypeScript 类型检查 |
| `npm run i18n:report` | 三语翻译覆盖率与缺失清单（缺失按回退链处理，不阻塞构建） |
| `npm run build:chunks` | 生成兼容用静态 JSON 分片到 `public/data/`（页面已不 fetch，`dev` / `build` 自动执行） |
| `npm run build` | `validate` + `build:chunks` + `astro build` |
| `npm run editor` | 本地填写服务，浏览器打开 `http://localhost:4329` |
| `npm run fetch-media` | 外链图片下载为本地 WebP 并改写 JSON（先加 `-- --dry-run` 只看改动） |
| `npm run migrate` | 旧版扁平「四类」数据 → 显式区块结构（幂等，自动 `.bak`） |
| `node scripts/migrate-behind-sources.mjs` | 作品花絮 `behindScenes[]` → `behindSources[]`（按原帖分组，逐部对账，幂等） |

### 2.4 部署前检查

1. `astro.config.mjs` 的 `site` 为站点域名、`base` 为子路径（当前 `/Wiki/stargallery_geewonii`）；canonical / hreflang / 资源 URL 都依赖它。
2. 执行 `npm run build`，确认 `dist/` 生成成功（当前 97 个 HTML）。
3. 整个 `dist/` 部署到静态托管。数据里的本地图片仍写以 `/` 开头的路径，渲染时由 `assetPath()` 补 `base`。
4. GitHub Pages 必须把 `dist/.nojekyll` 放到**发布源根目录**（如 `Wiki` 仓库根），否则 `_astro/` 会被 Jekyll 忽略导致 CSS/JS 404。
5. `public/data/` 是构建产物，不要手改；页面加载不依赖它。

---

## 三、项目结构速览

```
public/
  images/                       本地图片（thumbs/、full/、hero/、icons/、works/、remote/）
  images/placeholder-failed.webp        图片失败占位图（三语）
  images/placeholder-video-failed.webp  视频失败占位图（三语）
  data/                         构建生成的分片（勿手改，页面不 fetch）
  scripts/embed-min.js          Instagram 官方 embed 高度回填脚本（原样放置；改后先 node --check）
src/
  data/profile.json             明星信息与首页轮播
  data/tags.json                全局标签注册表（slug → 三语 label；**作品 tags 不走这里**）
  content/<slug>/<slug>.json    7 个分类的内容数据
  content/config.ts             Zod schema（含 works 专用 schema）
  i18n/{zh,en,ko}.ts            UI 文案字典（结构必须一致）
  lib/                          常量（分类 / 平台 / 播放源枚举）、数据读取、多语回退、日期与路径
  views/                        页面实现（Home / Works / WorkDetail / Category / Tags）
  pages/                        薄路由壳；[lang]/ 只生成 en / ko；works/{slug} 为详情页
  components/                   Header、抽屉、书脊卡、海报轮播、花絮卡、弹窗、返回顶部、进度线…
  scripts/                      原生 TS 交互（筛选排序、分组加载、弹窗、海报轮播、拖拽、视频、懒加载）
  styles/global.css             全局样式、断点、层级与色板令牌
scripts/                        数据校验、分片构建、迁移、外链本地化、花絮来源迁移
tools/                          本地填写表单与服务
astro.config.mjs                site / base / i18n 配置
```

---

## 四、内容数据

### 4.1 通用规则

- 每个分类 JSON 顶层固定为 `_comment` + `items`；`_comment` 用字符串数组写说明，不要写 `//` 注释。
- 多语字段（`title` / `description` / `roleName` / `behindSources[].title` 等）：可写中文字符串，或 `{ "zh": "...", "en": "...", "ko": "..." }`；缺失语言按「当前语言 → 中文 → 首个非空值」回退。描述里的 `\n` 渲染为换行。
- `date` 支持 `YYYY-MM-DD` 与 `YYYY-MM`；排序时 `YYYY-MM` 归一为当月 1 日，展示「yyyy 年 m 月」。
- 媒体统一走 `media` 数组，至少 1 项：
  - 图片：直接写 URL 字符串；本地路径以 `/` 开头且文件存在于 `public/`，或 `https://` 外链。
  - **Instagram 帖子**：图片位置直接填 `https://www.instagram.com/p/<短码>/`（兼容 `/reel/`、`/tv/`），弹窗自动换成官方 embed 并裁顶栏、回填高度；卡片首图会跳过它取后面的普通图片。
  - 视频：对象 `{ "url": "...", "poster": "...", "embed": "...", "duration": "03:25" }`；`url` 是来源页（用于匹配播放器与原始来源），`poster` 封面，`embed` 手动指定播放器（优先级最高），`duration` 卡片角标。
  - `media[0]` 自动作卡片首图：图片取 URL，视频取 `poster`；无 poster 用失败占位图。
- `sourceUrl` 必须是合法 `http(s)`；平台名由域名自动推导，不再存 `platform`。
- **标签有两套语义，别混用**：
  - 六个时间线分类（活动 / 杂志 / 粉丝见面会 / 机场照 / 路人照 / 日常照）的 `tags[]` 是 **slug**，必须先在 `src/data/tags.json` 注册，否则 `validate` 报错；标签还是筛选栏的筛选维度。
  - 作品的 `tags[]` 是**自由展示文案**，元素为三语对象 `{zh,en,ko}`，**无需注册**、不参与筛选。
- 旧结构中的 `id` / `platform` / `type` / `featured` 已移除。

### 4.2 四类：活动 / 杂志 / 粉丝见面会 / 机场照

`events`、`magazine`、`fanmeeting`、`airport` 使用**显式区块**结构：一个区块＝页面上一个「日期 + 标题」分组，标签与描述跟随区块内的每个来源。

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
| `title` | 区块 | 是 | 多语；同区块所有来源共用 |
| `sources[]` | 区块 | 是 | 至少 1 项；一个来源＝页面上一个框 |
| `sourceUrl` | 来源 | 否 | 弹窗「查看来源」跳转目标 |
| `tags[]` | 来源 | 否 | slug，须已注册 |
| `description` | 来源 | 否 | 多语，`\n` 换行 |
| `media[]` | 来源 | 是 | 图片字符串 / 视频对象混排 |

页面上每个来源框只显示 `media[0]`；点击后弹窗展示该来源全部媒体。

### 4.3 两类：路人照 / 日常照

`candid`、`daily` 使用**扁平条目**结构，无区块分组。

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
      "media": ["/images/full/candid-01.webp", "https://www.instagram.com/p/DgnLHaSE3IB/"]
    }
  ]
}
```

### 4.4 作品（`src/content/works/works.json`）

按 `kind` 区分：`film-tv` 走书脊卡片，`variety` 走网格卡片。**每一条都会生成独立详情页** `/works/{slug}/`。

```json
{
  "kind": "film-tv",
  "slug": "doctor-x-white-mafia",
  "date": "2026-10-09",
  "title": { "zh": "Doctor X：白色黑手党时代", "en": "Doctor X", "ko": "닥터 X" },
  "roleName": { "zh": "桂秀晶", "en": "Gye Soo-jung", "ko": "계수정" },
  "tags": [
    { "zh": "医疗 · 悬疑", "en": "Medical · Mystery", "ko": "의료 · 미스터리" },
    { "zh": "SBS 金土剧", "en": "SBS Fri–Sat", "ko": "SBS 금토드라마" }
  ],
  "watchLinks": [
    { "platform": "netflix", "url": "https://www.netflix.com/search?q=Doctor%20X" },
    { "platform": "viki", "url": "https://www.viki.com/search?q=Doctor%20X" }
  ],
  "poster": ["/images/works/poster-01.webp", "/images/works/poster-02.webp"],
  "behindSources": [
    {
      "date": "2026-11-16",
      "title": { "zh": "[BEHIND] 最终回来了", "ko": "[BEHIND] 마지막회 왔어요" },
      "sourceUrl": "https://www.highziumstudio.com/...",
      "description": { "zh": "幕后花絮" },
      "media": [
        "/images/works/bts-01.webp",
        { "url": "https://www.youtube.com/watch?v=xxxx", "poster": "/images/works/bts-02.webp" }
      ]
    }
  ],
  "characterPhoto": "/images/works/role.webp",
  "backgroundColor": "#7A1F1F",
  "spineImage": "/images/works/spine.webp"
}
```

综艺（`kind: "variety"`）用 `cover` 代替 `characterPhoto`，`roleName` 不需要；`poster` 可为空数组。

| 字段 | 必填 | 说明 |
|---|---|---|
| `slug` | 是 | **kebab-case 拉丁字符**、全站唯一、三语共用，决定路由 `/works/{slug}/`；确定后不要改（改动等于换 URL） |
| `kind` / `date` / `title` | 是 | 同通用规则 |
| `tags[]` | 否 | **三语对象或纯字符串**（纯字符串按中文）；免注册；为空则详情页不显示标签行 |
| `watchLinks[]` | 否 | 播放源 `{ platform, url }`；`platform` 取值见 `WATCH_PLATFORMS`（netflix / viki / disney / wavve / tving / iqiyi / tencent / youku / youtube / other）；为空则整行不渲染 |
| `poster[]` | film-tv 必填 | 海报数组（可本地或 https 外链），详情页轮播 + 查看器的数据源 |
| `behindSources[]` | 否 | **一条来源一个对象**：`{ date?, title?, sourceUrl?, description?, media[] }`，详情页渲染为「一来源一卡」，点击走通用媒体弹窗 |
| `characterPhoto` / `cover` / `backgroundImage` / `spineImage` | 视情况 | 只能本地 `/images/...` |
| `backgroundColor` | 否 | 3/6 位 hex |

- 书脊：填了 `spineImage` 走「直接图」，否则用 `characterPhoto` + `backgroundColor` / `backgroundImage` 组合。
- **旧字段 `behindScenes[]`（扁平媒体数组）已废弃**，由 `behindSources[]` 取代；历史数据用 `node scripts/migrate-behind-sources.mjs` 迁移（按原帖分组、未命中并入「花絮合集」兜底、逐部对账媒体数、幂等）。
- 播放源当前统一填平台**检索入口**（官方搜索页），不是剧集直链，`_comment` 已注明；补到官方直链后直接替换 `url` 即可。

### 4.5 首页个人信息（`src/data/profile.json`）

- `name` / `label`：三语明星名与区块标题，Header、抽屉、首屏大字统一读这里。
- `heroImages[]`：首页轮播大图，本地或 https 外链；第一张预加载保障 LCP。
- `fields[]`：每项 `{ label, value }`，均三语。
- `socialLinks[]`（可选）：`{ "source": "ig", "url": "..." }`；`source` 只能是 `ig` / `weibo` / `facebook` / `threads` / `x` / `tiktok`，图标为内置资源。

---

## 五、页面与交互

### 5.1 全局

- **顶部滚动进度线**：2px 橙线，贴在**导航条下方**（`top: var(--header-height)`，层级低于 header）；仅当页面高度 > 1.5 屏时出现。
- **返回顶部**：全站，滚动超过 0.8 屏后右下角浮出 44×44 圆形按钮（白底 + 描边 + 橙色 ↑，三语 `title`），点击平滑回顶。
- **Header**：首页只显示首屏大字、不显示 Header 名字；内页显示「明星名 + 换行小字（个人光影收藏馆）」两行。
- **抽屉导航**：左侧滑出，当前页高亮；`/works/{slug}/` 也会高亮「作品」；ESC / 遮罩 / 关闭按钮 / 点击链接关闭。
- **无障碍不是本项目目标**：不做 WCAG 达标、不加 `aria-*`、不做焦点陷阱与对比度分级（用户 2026-12-11 决策，见规范 §九）。仅保留 `prefers-reduced-motion` 降级、图片 `alt` 与 `<html lang>`。

### 5.2 首页

上下两屏：首屏全屏轮播（4s 自动播放、可暂停、焦点进入即停、圆点/箭头/计数、移动端可横滑），滚动后海报右→左退场、左侧信息逐行淡入。个人信息区内容未溢出时滚轮继续滚页面，不在信息区被截断。

### 5.3 作品列表（`/works/`）

- 影视＝书脊横排：卡片整张是 `<a>`，点击/回车进入详情页；两侧 56px 渐隐提示可横滑，溢出时 ≥1024px 显示 44px 箭头，轨道聚焦时 `←/→` 滚一卡宽；**桌面按住可拖拽横滚**（精细指针；拖拽 >6px 时吞掉随后的点击，避免误进详情）。
- 综艺＝网格（4 / 3 / 2 列），整卡也是 `<a>`。
- 0 条时区块保留高度并居中显示「暂无收录」。

### 5.4 作品详情（`/works/{slug}/`，三语各一套）

结构：面包屑 → Hero（左海报轮播｜右信息）→ 花絮 / 宣传活动 → 同系列导航 → Footer。

- **Hero 左**：海报主图 `clamp(260px, 22vw, 320px)`、`aspect-ratio: 3/4.2`、`max-height: 74vh`；下方 40×60 缩略条（可点、可按住拖拽横滚）、右上计数 `1 / 27`；不自动播放；主图点击或「点击查看大图」打开查看器（仅在海报内翻页）。
- **Hero 右**：eyebrow（年份 · 类型 · 饰 角色）→ `h1` 作品名 → 标签 pills（读 `works.tags`）→ 简介（桌面 4 行 / ≤600px 2 行，可展开、不内滚）→ 播放源多平台文字链 → 「共 N 张海报 · M 个花絮来源」。
- **花絮 / 宣传活动**：一来源一卡（16:10 封面 + 日期 + 两行标题 + 视频/N 张角标）；**首屏显示前 4 张（图片不懒加载）**，其余随滚动每批 8 张解锁；来源数 > 24 时才出现「加载更多 · 剩 N 个来源」按钮。点击卡片打开通用媒体弹窗（媒体范围＝该来源）。
- **同系列导航**：影视组内、综艺组内各取相邻作品，跨组不串。
- 断点：≤600px 单列（海报居中 220px，信息在下）；601–899px 仍两栏但收窄间距。

### 5.5 分类页（六个时间线分类）

- **筛选栏**：通栏 sticky（贴导航下方，glass + 模糊），**默认收起**（任何宽度都不自动展开）；收起态＝搜索 + 排序 + 「筛选 (n)」+ 计数，展开后是标签云；`Esc` 收起。
- **计数文案**：未筛选只显示「共 N 条」；有筛选才显示「共 N 条 · 筛选后 M 条」。
- **排序**：默认最新在前，切换后重排分组卡片/扁平卡片本身并重算分组状态（首行＝排序后的前 N 张），仅用户点击排序时回到页面顶部；状态写入 URL hash，深链打开不强制滚顶。
- **四类分组**：组内「加载更多」按屏批量补足（`max(列数×2, ceil(视口高/卡高)×列数)`，上限 36），按钮显示剩余量，点后焦点留在按钮；组内不注册滚动监听。
- **页面级加载**：四类滚动哨兵每次解锁 2 个分组（rAF 接力，页面不满一屏时不会卡住）；路人/日常卡片构建时全量内嵌，首屏只解锁到 100vh 的整行，滚动逐行补足并显示「已加载全部」。
- **空态**：分类本身 0 条只渲染一个中性「暂无收录」（不出现「减少标签」这类筛选措辞）；内容区有最小高度，footer 贴底。

### 5.6 弹窗

- 两种形态：内容弹窗（分类页来源 / 详情页花絮卡，带标题、日期、标签、描述、原始来源）与**查看器**（`is-viewer`，仅海报图片、计数、箭头，隐藏信息栏）。
- 媒体尺寸：图片 `max-height: 62vh` + `object-fit: contain`；**视频 iframe `height: max(500px, 80vh)`**（下限 500px、上限 80vh）。
- 双击媒体进入全屏，再次双击 / `Esc` 退出；桌面端弹窗底部固定显示「双击全屏查看」（挂在 `.modal__dialog` 上，不占媒体高度；≤1023px 隐藏）。
- **懒加载流水线**：当前媒体显示后立即预取下一张（`Map` 去重、失败静默、末张不回头），切换后再预取再下一张。
- **Instagram 帖子内嵌**：外层 `width: calc(100% - 112px)`（左右 44px 按钮 + 各 12px 内距；单媒体 100%），iframe `width:100%; margin-top:-54px` 裁顶栏，高度由 `public/scripts/embed-min.js` 监听 `postMessage` 回填；5s 内仍未回填则保留 180px 并露出「查看原始来源」。
- 图片使用 `data-src` + IntersectionObserver 懒加载（`referrerpolicy="no-referrer"`），容器固定 `aspect-ratio` 防抖动，失败显示三语占位图。

### 5.7 视频加载（四级降级）

1. 有 `embed` 直接用；否则按 `url` 域名匹配本地播放器规则生成 iframe —— YouTube / Bilibili / Vimeo / 腾讯（`v.qq.com/x/page/<vid>.html` → `v.qq.com/iframe/player.html?vid=<vid>`）。**iframe 不带 `referrerpolicy`**（2026-12-11 调整）。
2. 匹配失败且有 `poster`：先显示封面，点击再尝试播放。
3. `<video src="url">` 直接尝试。
4. 全失败只显示 `public/images/placeholder-video-failed.webp`（三语「视频加载失败，请查看原始来源」）。

---

## 六、新增一种语言

以新增日语 `ja` 为例（中文仍无前缀，其他语言用 `/ja/`）：

1. `astro.config.mjs` 的 `i18n.locales` 加入 `'ja'`。
2. `src/lib/constants.ts`：`LOCALES` / `NON_DEFAULT_LOCALES` 加入 `'ja'`；`CATEGORY_META`、`PLATFORM_LABEL`、`SOCIAL_META`、`WATCH_PLATFORM_LABEL` 补 `ja`。
3. 复制 `src/i18n/zh.ts` 为 `ja.ts` 逐条翻译，在 `src/i18n/index.ts` 导入并加入 `dicts`（结构必须与 `zh.ts` 完全一致）。
4. `src/lib/paths.ts` 的 `LANG_PREFIX` 改为 `/^\/(en|ko|ja)(?=\/|$)/`。
5. `src/lib/date.ts` 的 `LOCALE_MAP` 加 `ja: 'ja-JP'`，年月后缀映射加 `ja`。
6. 按需在 `global.css` 加 `html[lang='ja']` 的字体栈与 `--line-height-base`。
7. `src/data/tags.json` 每个标签补 `ja`；`profile.json` 的 `name` / `label` / `fields[]` 补 `ja`。
8. `src/content/config.ts` 的 `localizedString` 加 `ja: z.string().optional()`（否则 Zod 会剥离该字段）；作品 `tags[]` 用的是同一个 `localizedString`，自动生效。
9. 内容 JSON 逐步补 `ja`，未补字段自动回退中文。
10. `scripts/i18n-coverage.mjs`、`scripts/validate-data.mjs` 的语言循环加入 `'ja'`。
11. `src/pages/[lang]/**` 中写死的 `as 'en' | 'ko'` 改为 `as Locale`；`getStaticPaths()` 已读 `NON_DEFAULT_LOCALES`，无需新建页面文件（作品详情页会自动多出 23 条路径）。
12. 验证：`npm run check && npm run i18n:report && npm run validate && npm run build`。

`LangSwitcher`、`SeoHead`、`Base.astro`、`404.astro` 会依据 `LOCALES` 自动生成语言入口与 hreflang。

---

## 七、新增一个分类

以新增通用时间线分类 `interview`（采访）为例：

1. 确定 slug（小写字母 / 数字 / 连字符），定下后不要改。
2. 新建 `src/content/interview/interview.json`（`_comment` + `items`）：区块结构复制 `events`，扁平结构复制 `candid`。
3. `src/content/config.ts` 的 `collections` 加入 `interview: defineCollection({ type: 'data', schema: blockListSchema })`（扁平则 `flatListSchema`）。
4. `src/lib/constants.ts`：`CATEGORIES` 加入 `'interview'`；复用时间线布局时 `TIMELINE_CATEGORIES` 也加；`CATEGORY_META` 增加图标与三语名称。
5. 新增 `public/images/icons/interview.svg`（24×24 线性）。
6. 三个 `i18n/*.ts` 的 `nav` 段增加 `interview`。
7. 路由薄壳：新建 `src/pages/interview/index.astro` 与 `src/pages/[lang]/interview/index.astro`，复制 `events` 对应文件改 `category`。
8. 同步脚本里的分类清单：`scripts/validate-data.mjs`、`scripts/i18n-coverage.mjs`、`scripts/build-chunks.mjs`、`tools/editor-server.mjs`。
9. 需要专用布局时新建 `src/views/InterviewView.astro`，让路由薄壳指向它。
10. 验证：`npm run check && npm run validate && npm run build`，确认三语目录都已生成。

作品 `works` 是唯一带**详情页**的分类：新增同类「专用布局 + 详情页」时，参考 `src/content/config.ts` 的 `worksSchema`、`src/views/WorkDetailView.astro` 与 `src/pages/works/[slug].astro` / `src/pages/[lang]/works/[slug].astro` 这一对路由（中文无前缀、en/ko 走 `[lang]`，所以详情路由必须拆两个文件）。

---

## 八、注意事项

- **作品是唯一例外**：作品有独立详情页；其余分类的单条内容仍通过弹窗查看，不要再给活动/杂志等新增详情页。
- **UI 文案统一走多语字典**：改文案必须同步三个 `i18n/*.ts`，结构保持一致。
- **分类 slug 与作品 `slug` 确定后不要更改**（后者等于换 URL）。
- **路径约定**：`public/` 资源渲染时必须经 `assetPath()` 加 `base`；数据文件里仍写 `/` 开头。
- **性能预算**：单页 HTML ≤80KB、内嵌 JSON ≤40KB、首屏 JS ≤18KB（gzip）；正文零 Web Font，仅书名使用 1 个自托管子集字体。
- **验收命令**：内容改动后至少跑 `npm run check`、`npm run validate`、`npm run build`，全绿再部署。
- **改架构先改文档**：`AGENTS.md` 要求先更新 `docs/技术选型方案文档.md`，再改代码；设计类变更先改 `docs/页面设计与交互规范-v3.0.md`，并在 `docs/修改记录.md` 追加一条。

字段定义与交互规则以 `docs/技术选型方案文档.md`（v4.18）与 `docs/页面设计与交互规范-v3.0.md`（v3.2）为准，本文件是两者的可读摘要。
