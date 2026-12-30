# 明星个人光影档案馆（Star Gallery）

纯静态多语言明星影像收藏站：无后端、无数据库、无用户系统。内容以 JSON 文件维护，构建时预生成静态 HTML，可直接部署到 GitHub Pages / Vercel / Netlify 等任意静态托管平台。

- 语言：简体中文（默认，无前缀）、English（`/en/`）、한국어（`/ko/`）
- 分类：作品 `works`、活动 `events`、杂志 `magazine`、粉丝见面会 `fanmeeting`、机场照 `airport`、路人照 `candid`、日常照 `daily`
- 数据组织：按**年份目录**存放（`src/content/<分类>/<YYYY>/<分类>.json`）；作品再加一层**类型目录**（`works/<film|tv|variety>/<YYYY>/works.json`）。**作品条目不含 `kind`，类型由所在类型目录决定**（电影与电视剧共用影视结构，当前无电影）
- 页面规模：**3n + 28 个 HTML**＝9 个固定页 × 3 语言 + 作品详情 n × 3 + 1 个 404；当前仓内作品详情 23 个，共计 97 页
- 技术：Astro 6（SSG）+ TypeScript + 原生 Scoped CSS + 自建轻量 i18n + Zod 内容校验
- 当前内容以**金智媛**为主。改用其他明星时，替换 `src/data/profile.json`、`src/content/**/*.json` 与 `public/images/` 下对应资源即可
- 三语翻译：当前 1690 个多语字段 zh / en / ko 均为 100%，`npm run i18n:report` 无缺失

---

## 界面预览

| 首页（全屏轮播 + 信息区） | 作品列表（书脊卡横排） |
|---|---|
| ![首页](assets/readme/home.png) | ![作品列表](assets/readme/works.png) |

| 作品详情（海报轮播 + 花絮来源） | 分类页（年份 / 搜索 / 标签筛选） |
|---|---|
| ![作品详情](assets/readme/detail.png) | ![杂志分类页](assets/readme/magazine.png) |

<p>
  <img src="assets/readme/mobile.png" alt="移动端首页" width="320">
  <br>
  <sub>移动端首页（≤600px 单列布局）</sub>
</p>

> 以上截图取自 `npm run build` 后的静态产物（中文默认语言、桌面端 1440px 宽；杂志页为标签筛选「The Whoo」后的状态）；移动端为 430px 宽。

### 交互演示

| 首页轮播（箭头 / 圆点切换） | 分类页标签筛选（标签云选 The Whoo → 收起重排） |
|---|---|
| ![首页轮播交互](assets/readme/home.gif) | ![分类页标签筛选交互](assets/readme/filter.gif) |

| 抽屉导航（滑出 / 选中 / 关闭） | 媒体弹窗（打开 → 翻页 → 关闭） |
|---|---|
| ![抽屉导航交互](assets/readme/drawer.gif) | ![媒体弹窗交互](assets/readme/modal.gif) |

| 作品列表书脊拖拽（700px 窄视口：按住左右拖动横滚） |
|---|
| ![作品列表书脊拖拽交互](assets/readme/spine.gif) |

> GIF 同样由 `npm run build` 产物实录并压缩（常规交互为 1280×720 视口，书脊拖拽为 700×900 窄视口；为控制体积已缩放降帧）；片段仅展示核心操作路径，完整手势与键盘操作见下文各节。

---

## 一、本地搭建

### 1.1 环境要求

- Node.js 22.12.0+（推荐 22 LTS；Astro 6 最低要求）
- npm 9.6.5+（项目使用 `package-lock.json`）

### 1.2 安装与启动

```bash
npm install

npm run dev       # 开发服务器（http://localhost:4321/Wiki/stargallery_geewonii/，路径带 base）；自动拉起本地编辑服务
npm run build     # 类型检查 + 校验数据 + 输出静态站点到 dist/
npm run preview   # 预览 dist/ 产物（http://localhost:4321/Wiki/stargallery_geewonii/）；自动拉起本地编辑服务
```

### 1.3 常用命令

| 命令 | 作用 |
|---|---|
| `npm run dev` | 开发服务器；改 JSON / 组件后热更新；自动拉起本地编辑服务（`127.0.0.1:4329`，已在运行则复用） |
| `npm run preview` | 预览 `dist/` 静态产物（需先 `npm run build`）；同样自动拉起本地编辑服务（页面编辑保存后需重新 `npm run build` 才会反映到静态预览） |
| `npm run validate` | 校验目录层级与年份一致性、日期（真实日历）、视频对象、图片存在性、作品必填项（`slug` 跨目录唯一、类型目录与形态匹配、不得含 `kind`）、`watchLinks` 平台枚举、`tags` 三语格式、外链协议等 |
| `npm run check` | Astro / TypeScript 类型检查 |
| `npm run i18n:report` | 三语翻译覆盖率与缺失清单（按年份目录展开；缺失按回退链处理，不阻塞构建） |
| `npm run build` | `check` + `validate` + `astro build` |
| `npm run editor` | 本地填写服务，浏览器打开 `http://127.0.0.1:4329`（仅本机可访问；按「类型 + 年份」读写目录；`dev` / `preview` 会自动启动同一服务，也可单独运行） |
| `npm run fetch-media` | 递归扫描全部年份目录，外链图片（含作品 `behindSources[].media`）下载为本地 WebP 并改写 JSON（先加 `-- --dry-run` 只看改动） |

### 1.4 本地编辑模式（dev / preview）

仅当页面通过 `localhost` / `127.0.0.1` / `::1` 访问时启用（`astro dev`、`astro preview` 天然满足；部署到线上域名时不加载编辑脚本、不显示按钮）：

- 六个时间线分类页（活动 / 杂志 / 粉丝见面会 / 机场照 / 路人照 / 日常照）的每张卡片右上角出现「删除」「改分类」按钮；路人照 / 日常照的扁平卡片再追加「改其他」按钮（改该条目的三语标题与日期，跨年自动迁移年份目录）；活动 / 杂志 / 粉丝见面会 / 机场照的区域卡片标题旁出现「修改」按钮（改三语标题与日期）。作品列表页不加按钮。
- 作品详情页的每张花絮卡片右上角出现「删除」「改分类」按钮：删除仅从所属作品 `behindSources` 移除该条（不删媒体文件，删空后花絮区隐藏）；「改分类」复用 7 分类弹窗，可移到其他作品花絮 / 海报（海报仅取图片字符串 URL）或六个时间线分类（区域已有 / 新建、扁平）；花絮缺日期 / 标题时不可直接移入扁平分类。
- 批量操作模式：六类时间线分类页标题右侧、作品详情页花絮区标题右侧出现「批量操作」按钮（进入后切换为「退出批量」）；进入后每张卡片右上角显示勾选框、隐藏单卡按钮，点击卡片本身或勾选框切换选择（不打开媒体弹窗），底部固定栏显示「已选 N 张」+「批量删除」「批量改分类」「退出批量」（未选择时操作按钮禁用）。批量改分类沿用 7 分类与二级规则并按整批约束（区域年份 ±1、整批同源区域排除、作品海报要求所选卡片均有图片 URL、扁平目标要求均有日期与标题），新建区域表单留空必填；删除 / 改分类均事务执行，失败不改动数据；`dev` 保存后刷新并退出批量。
- 小卡片拖拽合入：桌面鼠标按住一张小卡片（来源卡、路人 / 日常扁平卡或作品详情页花絮卡）拖动超过 6px 后，拖到同页另一张小卡片上会出现橙色高亮框，松手弹出确认框；确认后源卡的媒体项按原顺序追加到目标卡片媒体末尾，源卡片从列表移除（若所属区域被删空则区域一并移除），源卡的来源 / 标题 / 描述 / 标签 / 日期全部丢弃，目标卡片首图与其余信息不变。取消、拖到空白或自身、按 Esc 均不修改数据。仅限同分类（作品页限同一作品）互并，与批量模式互斥；仅本机 `dev` / `preview` 可用。
- 「改分类」弹窗一级列出 7 大分类（作品 / 活动 / 杂志 / 粉丝见面会 / 机场照 / 路人照 / 日常照）：
  - 目标为活动 / 杂志 / 粉丝见面会 / 机场照：二级选择已有区域，或新建区域（三语标题 + 日期，随卡片原值预填）；若来源页面带生效的年份筛选（时间线页 hash `year=YYYY` 且为页面可选年份），已有区域仅显示筛选年份 ±1 年内的项并在上方提示范围，「新建区域…」保留；无筛选 / 非法年份 / 作品详情页不筛选；
  - 目标为作品：二级选择具体作品 + 用途——「花絮」追加到该作品 `behindSources[]`；「海报」仅把卡片媒体中的图片字符串 URL 追加到该作品 `poster[]`（视频 / IG 帖子对象不可作为海报，无图片项时禁用）；
  - 目标为路人照 / 日常照：按扁平条目结构直接写入（来源自身分类不可选）。
- 字段按目标结构映射：区域来源缺少的 `date` / `title` 取原区块；移入已有区域时丢弃原标题/日期（扁平条目原标题并入描述首行）；作品花絮不存 `tags`；删除仅移除 JSON 引用、不删媒体文件，区域来源删空后区块一并移除。
- 「改其他」弹窗（仅路人照 / 日常照）：三语标题 + 单日期，预填原值；标题至少一种语言非空、日期真实存在才可保存；日期格式 / 日历非法在弹窗内报错且不写入；扁平条目不做同名合并提示，允许同标题同日期并存。
- 区域修改保存时若与同分类其他区域「同名同时间」（`date` 相等且 zh/en/ko 回退标题文本一致），弹窗先提示「是否合并」：确认后把当前区域来源按顺序追加到已有区域并移除当前区域（已有区域标题与日期保持不变），取消则不写入。
- 写入经由 `tools/editor-server.mjs` 的 `/api/edit/*` 接口（仅监听 `127.0.0.1:4329`，POST 校验 Origin 仅允许本机来源，请求体上限 5MB；JSON 响应 `Cache-Control: no-store`；写前 `.bak`、原子写回、按年/类型目录全量重写并清理空目录）。弹窗每次实时拉取区域 / 作品列表，修改区域后「修改分类」显示最新标题与日期。`dev` 保存后页面自动刷新；`preview` 为静态产物，保存后会提示重新 `npm run build`。
- 区域卡片定位字段：`BlockData` 带 `entryId` / `blockIndex`，`DateGroup.astro` 输出 `data-entry-id` / `data-block-index`；花絮卡片带 `data-behind-cell`，供编辑脚本定位。

### 1.5 部署前检查

1. `astro.config.mjs` 的 `site` 为站点域名、`base` 为子路径（当前 `/Wiki/stargallery_geewonii`）；canonical / hreflang / 资源 URL 都依赖它。
2. 执行 `npm run build`，确认 `dist/` 生成成功（当前 97 个 HTML）。
3. 整个 `dist/` 部署到静态托管。数据里的本地图片仍写以 `/` 开头的路径，渲染时由 `assetPath()` 补 `base`。
4. GitHub Pages 必须把 `dist/.nojekyll` 放到**发布源根目录**（如 `Wiki` 仓库根），否则 `_astro/` 会被 Jekyll 忽略导致 CSS/JS 404。

---

## 二、项目结构速览

```
public/
  images/                       本地图片（可自行定义文件夹，placeholder-failed.webp 和 placeholder-video-failed.webp 不要删除）
  images/placeholder-failed.webp        图片失败占位图（三语）
  images/placeholder-video-failed.webp  视频失败占位图（三语）
  images/placeholder-ig-post.webp       首项 IG 帖子无 poster 的三语提示图（点击查看IG帖子详情）
  scripts/embed-min.js          Instagram 官方 embed 高度回填脚本（原样放置；改后先 node --check）
  fonts/                        自托管子集字体（正文零 Web Font，仅书名使用）
  videos/                       本地视频（/videos/ 路径）
src/
  data/profile.json             明星信息与首页轮播
  data/tags.json                全局标签注册表（slug → 三语 label；**作品 tags 不走这里**）
  content/<分类>/<YYYY>/<分类>.json 7 个分类的内容数据（按年份目录）
  content/works/<film|tv|variety>/<YYYY>/works.json  作品（类型目录 + 年份目录，条目无 kind）
  content.config.ts             Content Layer 集合定义 + Zod schema（works 为 z.union，类型由目录另行校验）
  i18n/{zh,en,ko}.ts            UI 文案字典（结构必须一致）
  lib/                          常量（分类 / 平台 / 播放源枚举）、数据读取、多语回退、日期、路径、视频与 IG 规则
  layouts/Base.astro            页面基础布局
  views/                        页面实现（Home / Works / WorkDetail / Category / Tags）
  pages/                        薄路由壳；[lang]/ 只生成 en / ko；works/{slug} 为详情页
  components/                   Header、抽屉、书脊卡、海报轮播、花絮卡、弹窗、返回顶部、进度线…
  scripts/                      原生 TS 交互（筛选排序、分组加载、弹窗、海报轮播、拖拽、视频、懒加载与图片并发队列、头像随机/轮播、本地编辑 admin-edit）
  styles/global.css             全局样式、断点、层级与色板令牌
scripts/                        数据校验、三语覆盖率报告、外链本地化、with-editor（dev / preview 自动拉起编辑服务）
tools/                          本地填写表单与编辑服务（editor-server / editor-core / editor.html）
astro.config.mjs                site / base / i18n 配置
```

---

## 三、内容数据

### 3.1 通用规则

- **目录结构**：数据文件落在 `src/content/<分类>/<YYYY>/<分类>.json`；作品为 `src/content/works/<film|tv|variety>/<YYYY>/works.json`。文件夹名是年份（条目 `date` 前 4 位），作品额外有一层类型目录；空年份 / 空类型不建目录，也不放 `.gitkeep`。
- **集合加载（Content Layer）**：`src/content.config.ts` 为每个分类声明 `glob` loader，扫描 `src/content/<分类>/**/*.json`；每个 JSON 分片是一个 entry（id 为相对集合目录的路径，如 `tv/2026/works`、`2026/events`），新增年份 / 类型目录无需改配置。
- **空集合警告**：某分类目录没有任何 JSON（当前 `candid` 无数据）时，`check` / `build` / `dev` 会打印 `[glob-loader] No files found...` 与 `The collection "candid" does not exist or is empty` 警告；这是 Content Layer 对空集合的提示，不影响退出码与页面生成，放入数据后自动消失。
- **内容 JSON 顶层只有 `{ "items": [...] }`**，不写 `_comment`；字段校验见 `src/content.config.ts`，目录与形态约束见 `scripts/validate-data.mjs`。
- 备份与迁移产物统一用 `.bak` 后缀（已 gitignore），不会被当作数据文件扫描。
- 多语字段（`title` / `description` / `roleName` / `behindSources[].title` 等）：可写中文字符串，或 `{ "zh": "...", "en": "...", "ko": "..." }`；缺失语言按「当前语言 → 中文 → 首个非空值」回退。描述里的 `\n` 渲染为换行。
- `date` 支持 `YYYY-MM-DD`、`YYYY-MM` 与 `YYYY`（仅知年份）；排序时 `YYYY-MM` 归一为当月 1 日、`YYYY` 归一为当年 1 月 1 日，展示对应年月 / 年份精度。
- 媒体统一走 `media` 数组，至少 1 项：
  - 图片：直接写 URL 字符串；本地路径以 `/` 开头且文件存在于 `public/`，或 `https://` 外链。
  - **Instagram 帖子**：图片位置可填 `https://www.instagram.com/p/<短码>/`（兼容 `/reel/`、`/reels/`、`/tv/`），或对象 `{ "url": "https://www.instagram.com/p/<短码>/", "poster": "/images/...", "imageCount": 4, "videoCount": 1 }`（`poster` 可本地或 https；`imageCount` / `videoCount` 可选、非负整数，填了不能同时为 0；**无 `embed` / `duration`**）。同一来源 `media` 可放多个 IG 帖子，共用一个弹窗左右切换（一次只渲染一个 embed）；卡片 / 花絮卡角标按总媒体数显示（普通图片、视频各计 1，IG 帖子按 `imageCount + videoCount` 累加、多帖子求和），总数大于 1 时沿用「N 张」，单媒体不显示角标。弹窗自动换成官方 embed 并裁顶栏、回填高度；卡片首图取 `poster`，首项无 `poster` 时显示三语提示图 `placeholder-ig-post.webp`（点击查看IG帖子详情）；IG 不在数组首项时可省略 `poster` 只填帖子链接。
  - 视频：对象 `{ "url": "...", "poster": "...", "embed": "...", "duration": "03:25" }`；`url` 是来源页（用于匹配播放器与原始来源）或 `/videos/` 下的本地 mp4 / webm（直接播放），`poster` 封面，`embed` 手动指定播放器（优先级最高），`duration` 卡片角标。
  - **YouTube 封面自动补充**：视频对象 `url` 为 YouTube 来源页且未填 `poster` 时，自动补 `https://img.youtube.com/vi/<id>/sddefault.jpg`（`sddefault` 体积更小、加载更快，不再使用 `maxresdefault`）；显式 `poster` 仍优先。部分视频缺 `sddefault` 时 YouTube 会返回 120×90 占位图（并非 404），dev 模式下卡片图片加载后按实际像素尺寸识别到该占位图，会立即改用 `hqdefault` 并调用本地编辑服务回写所在内容 JSON（生产环境无此逻辑）。
  - `media[0]` 自动作卡片首图：图片取 URL，视频取 `poster`；无 poster 用失败占位图。
- `sourceUrl` 必须是合法 `http(s)`；平台名由域名自动推导，不再存 `platform`。
- **标签有两套语义，别混用**：
  - 六个时间线分类（活动 / 杂志 / 粉丝见面会 / 机场照 / 路人照 / 日常照）的 `tags[]` 是 **slug**，必须先在 `src/data/tags.json` 注册，否则 `validate` 报错；标签还是筛选栏的筛选维度。
  - 作品的 `tags[]` 是**自由展示文案**，元素为三语对象 `{zh,en,ko}` 或纯字符串，**无需注册**、不参与筛选。
- 旧结构中的 `id` / `platform` / `type` / `featured` 已移除。

### 3.2 四类：活动 / 杂志 / 粉丝见面会 / 机场照

`events`、`magazine`、`fanmeeting`、`airport` 使用**显式区块**结构：一个区块＝页面上一个「日期 + 标题」分组，标签与描述跟随区块内的每个来源。

```json
{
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
| `media[]` | 来源 | 是 | 图片字符串 / 视频对象 / IG 帖子对象混排 |

页面上每个来源框只显示 `media[0]`；点击后弹窗展示该来源全部媒体。

### 3.3 两类：路人照 / 日常照

`candid`、`daily` 使用**扁平条目**结构，无区块分组。

```json
{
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

### 3.4 作品（`src/content/works/<film|tv|variety>/<YYYY>/works.json`）

**类型由所在类型目录决定，条目不含 `kind`**：`works/film/`（电影）与 `works/tv/`（电视剧）走书脊卡片，`works/variety/`（综艺）走网格卡片；展示层把电影与电视剧合并为「影视」一区。**每一条都会生成独立详情页** `/works/{slug}/`。

```json
{
  "items": [
    {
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
  ]
}
```

综艺（放 `works/variety/`）用 `cover` 代替 `characterPhoto`，不需要 `roleName`，`poster` 可为空数组；综艺条目不得出现 `roleName` / `characterPhoto` / `spineImage` / `backgroundColor` / `backgroundImage`，影视条目不得出现 `cover`（`validate` 会拦截）。

| 字段 | 必填 | 说明 |
|---|---|---|
| `slug` | 是 | **kebab-case 拉丁字符**、跨全部年份/类型目录唯一、三语共用，决定路由 `/works/{slug}/`；确定后不要改（改动等于换 URL） |
| `date` / `title` | 是 | 同通用规则；`date` 年份必须等于所在年份目录 |
| `roleName` | 影视必填 | 多语角色名；综艺不得出现 |
| `description` | 否 | 多语简介，Hero 右展示（可展开） |
| `sourceUrl` | 否 | 作品原始来源链接 |
| `tags[]` | 否 | **三语对象或纯字符串**（纯字符串按中文）；免注册；为空则详情页不显示标签行 |
| `watchLinks[]` | 否 | 播放源 `{ platform, url }`；`platform` 取值见 `WATCH_PLATFORMS`（netflix / viki / disney / wavve / tving / iqiyi / tencent / youku / youtube / bilibili / coupangplay / watcha / sbs官网 / mbc官网 / jtbc官网 / tvn官网 / other）；为空则整行不渲染 |
| `poster[]` | 影视必填（≥1）；综艺可空 | 海报数组（可本地或 https 外链），详情页轮播 + 查看器的数据源 |
| `behindSources[]` | 否 | **一条来源一个对象**：`{ date?, title?, sourceUrl?, description?, media[] }`，详情页渲染为「一来源一卡」，点击走通用媒体弹窗 |
| `characterPhoto`（影视）/ `cover`（综艺） | 是 | 仅本地 `/images/...` |
| `backgroundImage` / `spineImage` / `backgroundColor` | 否 | 仅影视，本地路径 / 3、6 位 hex |

- 书脊：填了 `spineImage` 走「直接图」，否则用 `characterPhoto` + `backgroundColor` / `backgroundImage` 组合。
- **旧字段 `behindScenes[]`（扁平媒体数组）已废弃**，由 `behindSources[]` 取代（一个来源一个对象，按原帖分组）。
- 播放源当前多为平台检索入口或作品页链接，补到直链后直接替换 `url` 即可。

### 3.5 首页个人信息（`src/data/profile.json`）

- `name` / `label`：三语明星名与区块标题，Header、抽屉、首屏大字统一读这里。
- `heroImages[]`：首页轮播大图，本地或 https 外链；第一张预加载保障 LCP。
- `avatars[]`：**必填，≥1 张本人头像**（如 `"/images/profile/avatar1.jpg"`），仅本地路径、不可外链。导航条（Header / 抽屉）每次打开随机取一张、两处同步；首页信息卡标题处多张 4s 自动轮播；favicon 取第一张。仅 1 张时轮播不启动。
- `fields[]`：每项 `{ label, value }`，均三语。
- `socialLinks[]`（可选）：`{ "source": "ig", "url": "..." }`；`source` 只能是 `ig` / `weibo` / `facebook` / `threads` / `x` / `tiktok`，图标为内置资源。

---

## 四、页面与交互

### 4.1 全局

- **顶部滚动进度线**：2px 橙线，贴在**导航条下方**（`top: var(--header-height)`，层级低于 header）；仅当页面高度 > 1.5 屏时出现。
- **返回顶部**：全站，滚动超过 0.8 屏后右下角浮出 44×44 圆形按钮（白底 + 描边 + 橙色 ↑，三语 `title`），点击平滑回顶。
- **Header**：首页只显示首屏大字、不显示 Header 名字；内页显示「明星名 + 换行小字（个人光影收藏馆）」两行。名字左侧有圆形头像（34×34），与抽屉头像同步随机取 `avatars[]` 一张。
- **抽屉导航**：左侧滑出，当前页高亮；`/works/{slug}/` 也会高亮「作品」，`/tags/` 高亮「标签」；ESC / 遮罩 / 关闭按钮 / 点击链接关闭。头部名字左侧有圆形头像（40×40），与 Header 同步。
- **头像展示**：导航条头像每次打开页面随机取一张、Header 与抽屉两处同步；首页信息卡标题左侧三张头像 4s 轮播（与标题间距 8px）；站点图标取第一张头像。数据源均为 `avatars[]`，后台标签页与 `prefers-reduced-motion` 下不自动轮播。
- **图片加载**：列表与卡片图片懒加载统一走并发队列，**最多 4 个并行请求**（外链同源并发过高易导致部分请求失败，而 `<img>` 失败不会自动重试）；`load` / `error` 后释放槽位再取下一个，失败仍落占位图。
- **无障碍不是本项目目标**：不做 WCAG 达标、不写 `aria-*`、不做焦点陷阱与对比度分级，交互以视觉与鼠标/触屏操作为准。仅保留 `prefers-reduced-motion` 降级、图片 `alt` 与 `<html lang>` 这类渲染正确性所需的部分。

### 4.2 首页

上下两屏：首屏全屏轮播（4s 自动播放、可暂停、焦点进入即停、圆点/箭头/计数、移动端可横滑），滚动后海报右→左退场、左侧信息逐行淡入。个人信息区内容未溢出时滚轮继续滚页面，不在信息区被截断。信息卡标题行左侧为头像轮播（`avatars[]`，48×48，4s 切换，与标题间距 8px）。

![首页首屏](assets/readme/home.png)

### 4.3 作品列表（`/works/`）

- 影视＝书脊横排：卡片整张是 `<a>`，点击/回车进入详情页；两侧 56px 渐隐提示可横滑，溢出时 ≥1024px 显示 44px 箭头，轨道聚焦时 `←/→` 滚一卡宽；**桌面按住可拖拽横滚**（精细指针；拖拽 >6px 时吞掉随后的点击，避免误进详情）。
- 综艺＝网格（4 / 3 / 2 列），整卡也是 `<a>`。
- 0 条时区块保留高度并居中显示「暂无收录」。

![作品列表](assets/readme/works.png)

### 4.4 作品详情（`/works/{slug}/`，三语各一套）

结构：面包屑 → Hero（左海报轮播｜右信息）→ 花絮 / 宣传活动 → 同系列导航 → Footer。

- **Hero 左**：海报主图 `clamp(260px, 22vw, 320px)`、`aspect-ratio: 3/4.2`、`max-height: 74vh`；下方 40×60 缩略条（可点、可按住拖拽横滚）、右上计数 `1 / 27`；不自动播放；主图点击或「点击查看大图」打开查看器（仅在海报内翻页）。
- **Hero 右**：eyebrow（年份 · 类型 · 饰 角色）→ `h1` 作品名 → 标签 pills（读 `works.tags`）→ 简介（桌面 4 行 / ≤600px 2 行，可展开、不内滚）→ 播放源多平台文字链 → 「共 N 张海报 · M 个花絮来源」。
- **花絮 / 宣传活动**：一来源一卡（16:10 封面 + 日期 + 两行标题 + 视频/N 张角标）；**首屏显示前 4 张（图片不懒加载）**，其余随滚动每批 8 张解锁；来源数 > 24 时才出现「加载更多 · 剩 N 个来源」按钮。点击卡片打开通用媒体弹窗（媒体范围＝该来源）。
- **同系列导航**：影视组内、综艺组内各取相邻作品，跨组不串。
- 断点：≤600px 单列（海报居中 220px，信息在下）；601–899px 仍两栏但收窄间距。

![作品详情](assets/readme/detail.png)

### 4.5 分类页（六个时间线分类）

- **筛选栏**：通栏 sticky（贴导航下方，glass + 模糊），**默认收起**（任何宽度都不自动展开）；收起态＝年份筛选 + 搜索 + 排序 + 「筛选 (n)」+ 计数，展开后是标签云；`Esc` 收起。年份筛选按钮位于搜索框左侧（年份下拉：全部年份 + 当前分类实际年份倒序，选中后写入 `#year=YYYY` 并与标签 / 搜索 AND 过滤；「清除筛选」同时清除年份）。年份筛选只收敛范围，不触发全量展开：仍按前 2 个匹配分组 + 组内「加载更多」+ 滚动解锁懒加载；标签 / 搜索筛选才进入全量匹配展示。
- **计数文案**：未筛选只显示「共 N 条」；有筛选才显示「共 N 条 · 筛选后 M 条」。
- **排序**：默认最新在前，切换后重排分组卡片/扁平卡片本身并重算分组状态（首行＝排序后的前 N 张），仅用户点击排序时回到页面顶部；状态写入 URL hash，深链打开不强制滚顶。
- **四类分组**：组内「加载更多」按屏批量补足（`max(列数×2, ceil(视口高/卡高)×列数)`，上限 36），按钮显示剩余量，点后焦点留在按钮；组内不注册滚动监听。
- **页面级加载**：四类滚动哨兵每次解锁 2 个分组（rAF 接力，页面不满一屏时不会卡住）；路人/日常卡片构建时全量内嵌，首屏只解锁到 100vh 的整行，滚动逐行补足并显示「已加载全部」。
- **空态**：分类本身 0 条只渲染一个中性「暂无收录」（不出现「减少标签」这类筛选措辞）；内容区有最小高度，footer 贴底。

![分类页](assets/readme/magazine.png)

### 4.6 标签总览页（`/tags/`）

- 入口在抽屉导航「标签」；三语各一份（`/tags/`、`/en/tags/`、`/ko/tags/`）。
- 仅汇总六个时间线分类中实际被使用的标签（作品的展示标签不计入），按总引用次数倒序排列，每项显示三语标签名与引用次数。
- 点击某个标签跳转到使用次数最多的分类页，并带上 `#tags=<slug>` 直接应用该标签筛选。

### 4.7 弹窗

- 两种形态：内容弹窗（分类页来源 / 详情页花絮卡，带标题、日期、标签、描述、原始来源）与**查看器**（`is-viewer`，仅海报图片、计数、箭头，隐藏信息栏）。
- 媒体尺寸：图片 `max-height: 62vh` + `object-fit: contain`；**视频 iframe `height: max(500px, 80vh)`**（下限 500px、上限 80vh）。
- 双击媒体进入全屏，再次双击 / `Esc` 退出；桌面端弹窗底部固定显示「双击全屏查看」（挂在 `.modal__dialog` 上，不占媒体高度；≤1023px 隐藏）。
- **懒加载流水线**：当前媒体显示后立即预取下一张（`Map` 去重、失败静默、末张不回头），切换后再预取再下一张。
- **Instagram 帖子内嵌**：外层 `width: calc(100% - 112px)`（左右 44px 按钮 + 各 12px 内距；单媒体 100%），iframe `width:100%; margin-top:-54px` 裁顶栏，高度由 `public/scripts/embed-min.js` 监听 `postMessage` 回填；5s 内仍未回填则保留 180px 并露出「查看原始来源」。
- 图片使用 `data-src` + IntersectionObserver 懒加载（`referrerpolicy="no-referrer"`），容器固定 `aspect-ratio` 防抖动，失败显示三语占位图；列表图片由统一队列限制最多 4 个并行请求。

### 4.8 视频加载（四级降级）

1. 有 `embed` 直接用；否则按 `url` 域名匹配本地播放器规则生成 iframe —— YouTube / Bilibili / Vimeo / 腾讯（`v.qq.com/x/page/<vid>.html` → `v.qq.com/iframe/player.html?vid=<vid>`）。**iframe 不带 `referrerpolicy`**。
2. 匹配失败且有 `poster`：先显示封面，点击再尝试播放。
3. `<video src="url">` 直接尝试（含 `/videos/` 本地视频）。
4. 全失败只显示 `public/images/placeholder-video-failed.webp`（三语「视频加载失败，请查看原始来源」）。

---

## 五、新增一种语言

以新增日语 `ja` 为例（中文仍无前缀，其他语言用 `/ja/`）：

1. `astro.config.mjs` 的 `i18n.locales` 加入 `'ja'`。
2. `src/lib/constants.ts`：`LOCALES` / `NON_DEFAULT_LOCALES` 加入 `'ja'`；`CATEGORY_META`、`PLATFORM_LABEL`、`SOCIAL_META`、`WATCH_PLATFORM_LABEL` 补 `ja`。
3. 复制 `src/i18n/zh.ts` 为 `ja.ts` 逐条翻译，在 `src/i18n/index.ts` 导入并加入 `dicts`（结构必须与 `zh.ts` 完全一致）。
4. `src/lib/paths.ts` 的 `LANG_PREFIX` 改为 `/^\/(en|ko|ja)(?=\/|$)/`。
5. `src/lib/date.ts` 的 `LOCALE_MAP` 加 `ja: 'ja-JP'`，年月后缀映射加 `ja`。
6. 按需在 `global.css` 加 `html[lang='ja']` 的字体栈与 `--line-height-base`。
7. `src/data/tags.json` 每个标签补 `ja`；`profile.json` 的 `name` / `label` / `fields[]` 补 `ja`。
8. `src/content.config.ts` 的 `localizedString` 加 `ja: z.string().optional()`（否则 Zod 会剥离该字段）；作品 `tags[]` 用的是同一个 `localizedString`，自动生效。
9. 内容 JSON 逐步补 `ja`，未补字段自动回退中文。
10. `scripts/i18n-coverage.mjs`、`scripts/validate-data.mjs` 的语言循环加入 `'ja'`。
11. `src/pages/[lang]/**` 中写死的 `as 'en' | 'ko'` 改为 `as Locale`；`getStaticPaths()` 已读 `NON_DEFAULT_LOCALES`，无需新建页面文件（作品详情页会为每部作品自动生成新语言路径）。
12. 验证：`npm run check && npm run i18n:report && npm run validate && npm run build`。

`LangSwitcher`、`SeoHead`、`Base.astro`、`404.astro` 会依据 `LOCALES` 自动生成语言入口与 hreflang。

---

## 六、新增一个分类

以新增通用时间线分类 `interview`（采访）为例：

1. 确定 slug（小写字母 / 数字 / 连字符），定下后不要改。
2. 新建 `src/content/interview/<YYYY>/interview.json`（顶层只有 `items`）：区块结构复制 `events/<YYYY>/events.json`，扁平结构复制 `candid/<YYYY>/candid.json`。**一开头只建实际有数据的年份目录即可**，后续按年新增。
3. `src/content.config.ts` 的 `collections` 加入 `interview: defineCollection({ loader: glob({ pattern: '**/*.json', base: './src/content/interview' }), schema: blockListSchema })`（扁平则 `flatListSchema`）；`glob` 从 `astro/loaders` 导入。
4. `src/lib/constants.ts`：`CATEGORIES` 加入 `'interview'`；复用时间线布局时 `TIMELINE_CATEGORIES` 也加；`CATEGORY_META` 增加图标与三语名称。
5. 新增 `public/images/icons/interview.svg`（24×24 线性）。
6. 三个 `i18n/*.ts` 的 `nav` 段增加 `interview`。
7. 路由薄壳：新建 `src/pages/interview/index.astro` 与 `src/pages/[lang]/interview/index.astro`，复制 `events` 对应文件改 `category`。
8. 同步脚本里的分类清单：`scripts/validate-data.mjs`、`scripts/i18n-coverage.mjs`、`tools/editor-server.mjs`。
9. 需要专用布局时新建 `src/views/InterviewView.astro`，让路由薄壳指向它。
10. 验证：`npm run check && npm run validate && npm run build`，确认三语目录都已生成。

作品 `works` 是唯一带**详情页**的分类：新增同类「专用布局 + 详情页」时，参考 `src/content.config.ts` 的 `worksSchema`、`src/views/WorkDetailView.astro` 与 `src/pages/works/[slug].astro` / `src/pages/[lang]/works/[slug].astro` 这一对路由（中文无前缀、en/ko 走 `[lang]`，所以详情路由必须拆两个文件）。

---

## 七、注意事项

- **数据按年份目录维护**：一个年份一个文件夹（`<分类>/<YYYY>/`），文件夹名必须等于条目 `date` 的年份；作品另有一层类型目录 `<film|tv|variety>`。
- **作品类型＝目录**：条目不再写 `kind`；影视条目与综艺条目分别放 `works/tv|film/` 与 `works/variety/`，字段形态不对会被 `validate` 拦截。电影与电视剧在页面上合并展示。
- **作品是唯一例外**：作品有独立详情页；其余分类的单条内容仍通过弹窗查看，不要再给活动/杂志等新增详情页。
- **UI 文案统一走多语字典**：改文案必须同步三个 `i18n/*.ts`，结构保持一致。
- **分类 slug 与作品 `slug` 确定后不要更改**（后者等于换 URL）。
- **路径约定**：`public/` 资源渲染时必须经 `assetPath()` 加 `base`；数据文件里仍写 `/` 开头。
- **性能预算**：单页 HTML ≤80KB、内嵌 JSON ≤40KB、首屏 JS ≤18KB（gzip）；正文零 Web Font，仅书名使用 1 个自托管子集字体。
- **本地编辑模式只在本机生效**：`dev` / `preview` 通过 `localhost` / `127.0.0.1` 访问时分类页才注入编辑按钮并写入 `src/content`；线上域名不加载编辑脚本。
- **验收命令**：内容改动后至少跑 `npm run check`、`npm run validate`、`npm run build`，全绿再部署。

本文件即项目对外说明的唯一入口；内容字段、交互规则与验收标准均以本文件为准，代码为准绳。
