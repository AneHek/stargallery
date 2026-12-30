/**
 * 本地 dev/preview 卡片与区域编辑（v4.26，v4.29 扁平卡片追加「改其他」，v4.30 作品花絮卡片）。
 *
 * 仅在 6 个时间线分类页与作品详情页、且通过 localhost / 127.0.0.1 访问时按需加载：
 *  - 分类页卡片（.media-grid__cell[data-source-id]）右上角注入「删除」「改分类」按钮；
 *    路人照 / 日常照的扁平卡片额外注入「改其他」按钮（修改标题与日期，v4.29）；
 *  - 区域卡片（.date-group[data-entry-id]，仅活动/杂志/粉丝见面会/机场照）标题旁注入「修改」按钮；
 *  - 作品详情页花絮卡片（.behind-cell[data-behind-cell]）右上角注入「删除」「改分类」按钮（v4.30）；
 *  - 分类页标题右侧 / 作品花絮区工具区注入「批量操作」切换：进入后卡片可勾选并批量删除 / 改分类（v4.32）；
 *  - 小卡片整卡拖拽到同分类 / 同作品另一张小卡片：确认后媒体追加到目标末尾、源卡移除（v4.34）；
 *  - 弹窗通过 tools/editor-server.mjs（127.0.0.1:4329）读写 src/content JSON。
 * 生产部署（非本机域名）不会加载本模块。
 */
/** 编辑服务地址（仅本机回环地址） */
const API_BASE = 'http://127.0.0.1:4329';
/** 7 大分类（弹窗一级选择顺序与导航一致） */
const EDIT_CATEGORIES = [
  'works',
  'events',
  'magazine',
  'fanmeeting',
  'airport',
  'candid',
  'daily',
] as const;
type EditCategory = (typeof EDIT_CATEGORIES)[number];
/** 区域型分类：有「日期+标题」区块卡片 */
const BLOCK_CATEGORIES = new Set<EditCategory>(['events', 'magazine', 'fanmeeting', 'airport']);
/** 扁平分类：卡片即条目，无区域卡片 */
const FLAT_CATEGORIES = new Set<EditCategory>(['candid', 'daily']);
/** 当前构建是否为 astro dev（preview 为静态产物，保存后需重新 build） */
const IS_DEV = import.meta.env.DEV;

/** 多语原始标题（字符串或 {zh,en,ko}） */
type RawTitle = string | Partial<Record<'zh' | 'en' | 'ko', string>> | undefined;

interface BlockOption {
  entryId: string;
  blockIndex: number;
  date: string;
  title?: RawTitle;
}

interface WorkOption {
  slug: string;
  title: string;
  kind: string;
  date: string;
}

interface SourceInfo {
  kind: 'source' | 'flat' | 'behind';
  date?: string;
  title?: RawTitle;
  mediaCount: number;
  imageCount: number;
  originBlock: { entryId: string; blockIndex: number } | null;
}

interface RegionInfo {
  date: string;
  title?: RawTitle;
}

/** 三语标题 + 单一日期（区域与扁平条目编辑共用表单） */
interface TitleDatePayload {
  title: { zh: string; en: string; ko: string };
  date: string;
}

/** 提交修改区域时的请求体 */
interface RegionPayload extends TitleDatePayload {
  category: EditCategory;
  entryId: string;
  blockIndex: number;
}

/** 409 冲突响应体 */
interface RegionConflictData {
  conflict?: boolean;
  target: { entryId: string; date: string; title?: RawTitle };
  sourceCount?: number;
}

type Lang = 'zh' | 'en' | 'ko';

const CATEGORY_LABELS: Record<Lang, Record<EditCategory, string>> = {
  zh: {
    works: '作品',
    events: '活动',
    magazine: '杂志',
    fanmeeting: '粉丝见面会',
    airport: '机场照',
    candid: '路人照',
    daily: '日常照',
  },
  en: {
    works: 'Works',
    events: 'Events',
    magazine: 'Magazine',
    fanmeeting: 'Fan Meeting',
    airport: 'Airport',
    candid: 'Candid',
    daily: 'Daily',
  },
  ko: {
    works: '작품',
    events: '행사',
    magazine: '화보',
    fanmeeting: '팬미팅',
    airport: '공항',
    candid: '직캠·목격',
    daily: '일상',
  },
};

const UI_TEXT: Record<Lang, Record<string, string>> = {
  zh: {
    delete: '删除',
    move: '改分类',
    editRegion: '修改',
    current: '当前',
    deleteTitle: '删除卡片',
    deleteConfirm:
      '确认删除该卡片？仅从数据文件中移除该引用，不删除图片 / 视频文件；若所属区域删除后为空将一并移除。',
    behindDeleteConfirm:
      '确认删除该花絮卡片？仅从所属作品的 behindSources 中移除该条，不删除图片 / 视频文件。',
    deleteButton: '确认删除',
    moveTitle: '修改分类',
    chooseCategory: '目标分类',
    targetRegion: '目标区域',
    targetRegionPlaceholder: '请选择目标区域',
    yearRangeHint: '当前页面年份筛选：{year} 年，仅显示 {from}–{to} 年的区域。',
    newRegionOption: '新建区域…',
    newRegionTitle: '新建区域标题（至少填写一种语言）',
    existingRegionHint:
      '移入已有区域：来源只保留 sourceUrl / tags / description / media；扁平条目的原标题会并入描述首行。',
    newRegionHint: '新建区域：日期与标题写入新区域卡片，来源本身只保留来源字段与媒体。',
    zhTitle: '中文标题',
    enTitle: 'English title',
    koTitle: '한국어 제목',
    date: '日期',
    datePlaceholder: 'YYYY-MM-DD / YYYY-MM / YYYY',
    targetWork: '目标作品',
    selectWork: '请选择作品',
    purpose: '用途',
    purposeBehind: '花絮（追加到 behindSources）',
    purposePoster: '海报（仅追加图片 URL 到 poster）',
    behindHint: '花絮：保留日期 / 标题 / 来源 / 描述 / 媒体；作品花絮不存标签，标签不会带入。',
    posterHint: '海报：仅提取卡片媒体中的图片 URL 追加到作品 poster[]，标题 / 日期 / 描述 / 标签不写入。',
    posterDisabled: '（该卡片媒体中没有图片字符串，视频 / IG 帖子对象不支持作为海报）',
    flatHint: '目标为扁平分类（无区域卡片）：按扁平条目结构直接写入，日期与标题沿用卡片原值。',
    flatMissingMeta:
      '该卡片缺少日期或标题（作品花絮可能无日期），无法直接移入扁平分类；请先移入区域型分类并补填日期。',
    batchEnter: '批量操作',
    batchExit: '退出批量',
    batchSelect: '选择该卡片',
    batchSelected: '已选 {n} 张',
    batchDelete: '批量删除',
    batchMove: '批量改分类',
    batchDeleteTitle: '批量删除卡片',
    batchDeleteConfirm:
      '确认删除已选的 {n} 张卡片？仅从数据文件移除引用，不删除图片 / 视频文件；删空的区域会一并移除。',
    behindBatchDeleteConfirm:
      '确认删除已选的 {n} 张花絮卡片？仅从所属作品的 behindSources 移除，不删除图片 / 视频文件。',
    batchMoveTitle: '批量修改分类',
    batchMoveSummary: '已选 {n} 张卡片',
    batchExistingRegionHint:
      '移入已有区域：所选卡片的来源字段并入该区域；扁平条目 / 花絮原标题会并入各自描述首行；区域标题与日期保持不变。',
    batchNewRegionHint: '新建区域：所选 {n} 张卡片全部移入同一个新建区域，区域标题与日期由下方填写。',
    batchFlatHint: '目标为扁平分类：所选 {n} 张卡片按扁平条目逐条写入，各自沿用原日期与标题。',
    batchFlatMissingMeta:
      '所选卡片中有缺少日期或标题的项（作品花絮可能无日期），无法移入扁平分类；请改选区域型分类并补填日期。',
    posterDisabledBatch: '（所选卡片中有不含图片字符串的媒体，视频 / IG 帖子对象不支持作为海报）',
    regionTitle: '修改区域',
    regionHint: '标题至少填写一种语言；日期支持 YYYY-MM-DD / YYYY-MM / YYYY 且真实存在。',
    editItem: '改其他',
    itemTitle: '修改标题与时间',
    itemHint: '标题至少填写一种语言；日期支持 YYYY-MM-DD / YYYY-MM / YYYY 且真实存在。',
    regionMergeTitle: '合并区域？',
    mergePrompt: '已存在同名同时间的区域，是否合并？',
    mergeHint: '确认后当前区域的 {n} 个来源将追加到已有区域，当前区域卡片会被移除；已有区域的标题与日期保持不变。',
    mergeConfirm: '确认合并',
    mergeTitle: '合并卡片',
    mergeBody:
      '将把被拖拽卡片的 {n} 项媒体追加到「{target}」末尾。被拖拽卡片的来源、标题和描述将被丢弃，原卡片从列表移除。',
    mergeButton: '确认合并',
    mergeTargetFallback: '目标卡片',
    loading: '加载中…',
    confirm: '确认',
    cancel: '取消',
    noWorks: '暂无可选作品',
    savedDev: '已保存，正在刷新…',
    savedPreview: '已写入数据文件。preview 为静态构建产物，请重新执行 npm run build 后刷新页面。',
    requestFailed: '请求失败',
  },
  en: {
    delete: 'Delete',
    move: 'Move',
    editRegion: 'Edit',
    current: 'current',
    deleteTitle: 'Delete card',
    deleteConfirm:
      'Delete this card? Only the JSON reference is removed; image / video files are kept. An empty region is removed together with the card.',
    behindDeleteConfirm:
      'Delete this behind-the-scenes card? It is only removed from the work behindSources; image / video files are kept.',
    deleteButton: 'Delete',
    moveTitle: 'Change category',
    chooseCategory: 'Target category',
    targetRegion: 'Target region',
    targetRegionPlaceholder: 'Select a target region',
    yearRangeHint: 'Page year filter active: {year}, showing regions from {from} to {to} only.',
    newRegionOption: 'New region…',
    newRegionTitle: 'New region title (at least one language)',
    existingRegionHint:
      'Moving into an existing region keeps only sourceUrl / tags / description / media; a flat item title is merged into the first line of the description.',
    newRegionHint: 'New region: date and title go to the new region card; the source keeps only source fields and media.',
    zhTitle: '中文标题',
    enTitle: 'English title',
    koTitle: '한국어 제목',
    date: 'Date',
    datePlaceholder: 'YYYY-MM-DD / YYYY-MM / YYYY',
    targetWork: 'Target work',
    selectWork: 'Select a work',
    purpose: 'Purpose',
    purposeBehind: 'Behind-the-scenes (append to behindSources)',
    purposePoster: 'Poster (append image URLs to poster only)',
    behindHint: 'Behind-the-scenes: keeps date / title / source / description / media; work behind-sources do not store tags.',
    posterHint: 'Poster: only image URLs from card media are appended to the work poster[]; title / date / description / tags are not written.',
    posterDisabled: ' (this card has no image string media; video / IG objects cannot be posters)',
    flatHint: 'Flat category target: written as a flat item directly, keeping the card date and title.',
    flatMissingMeta:
      'This card lacks a date or title (some work behind-the-scenes items have no date), so it cannot move directly into a flat category. Move it to a region category and fill in the date first.',
    batchEnter: 'Batch',
    batchExit: 'Exit batch',
    batchSelect: 'Select this card',
    batchSelected: '{n} selected',
    batchDelete: 'Delete selected',
    batchMove: 'Move selected',
    batchDeleteTitle: 'Delete selected cards',
    batchDeleteConfirm:
      'Delete the {n} selected cards? Only the JSON references are removed; image / video files are kept. Emptied regions are removed together with the cards.',
    behindBatchDeleteConfirm:
      'Delete the {n} selected behind-the-scenes cards? They are only removed from their works behindSources; image / video files are kept.',
    batchMoveTitle: 'Change categories (batch)',
    batchMoveSummary: '{n} cards selected',
    batchExistingRegionHint:
      'Moving into an existing region: source fields of the selected cards are added to that region; flat / behind titles are merged into the first line of each description; the region title and date stay unchanged.',
    batchNewRegionHint: 'New region: all {n} selected cards move into one new region; fill in the region title and date below.',
    batchFlatHint: 'Flat category target: the {n} selected cards are written as flat items one by one, each keeping its own date and title.',
    batchFlatMissingMeta:
      'Some selected cards lack a date or title (work behind-the-scenes items may have no date), so they cannot move into a flat category. Pick a region category and fill in the date instead.',
    posterDisabledBatch:
      ' (some selected cards have no image string in their media; video / IG post objects cannot be posters)',
    regionTitle: 'Edit region',
    regionHint: 'At least one language is required; date supports YYYY-MM-DD / YYYY-MM / YYYY and must exist.',
    editItem: 'Edit info',
    itemTitle: 'Edit title & date',
    itemHint: 'At least one language is required; date supports YYYY-MM-DD / YYYY-MM / YYYY and must exist.',
    regionMergeTitle: 'Merge region?',
    mergePrompt: 'A region with the same title and date already exists. Merge into it?',
    mergeHint: 'After confirming, the {n} sources of the current region will be appended to the existing region and the current region card will be removed; the existing title and date stay unchanged.',
    mergeConfirm: 'Merge',
    mergeTitle: 'Merge cards',
    mergeBody:
      '{n} media item(s) from the dragged card will be appended to the end of "{target}". The dragged card\'s source, title and description will be discarded, and the card will be removed from the list.',
    mergeButton: 'Merge',
    mergeTargetFallback: 'target card',
    loading: 'Loading…',
    confirm: 'Confirm',
    cancel: 'Cancel',
    noWorks: 'No works available',
    savedDev: 'Saved, reloading…',
    savedPreview: 'Data file updated. Preview serves static output; run npm run build and refresh.',
    requestFailed: 'Request failed',
  },
  ko: {
    delete: '삭제',
    move: '분류 변경',
    editRegion: '수정',
    current: '현재',
    deleteTitle: '카드 삭제',
    deleteConfirm:
      '이 카드를 삭제할까요? JSON 참조만 제거하며 이미지 / 동영상 파일은 삭제하지 않습니다. 비게 된 영역도 함께 제거됩니다.',
    behindDeleteConfirm:
      '이 비하인드 카드를 삭제할까요? 소속 작품의 behindSources에서 항목만 제거하며 이미지 / 동영상 파일은 삭제하지 않습니다.',
    deleteButton: '삭제',
    moveTitle: '분류 변경',
    chooseCategory: '대상 분류',
    targetRegion: '대상 영역',
    targetRegionPlaceholder: '대상 영역 선택',
    yearRangeHint: '현재 페이지 연도 필터: {year}년, {from}–{to}년 영역만 표시합니다.',
    newRegionOption: '새 영역…',
    newRegionTitle: '새 영역 제목 (한 가지 언어 이상)',
    existingRegionHint:
      '기존 영역으로 이동하면 sourceUrl / tags / description / media만 유지되며, 플랫 항목의 제목은 설명 첫 줄에 합쳐집니다.',
    newRegionHint: '새 영역: 날짜와 제목은 새 영역 카드에 기록되고, 출처는 출처 필드와 미디어만 유지됩니다.',
    zhTitle: '中文标题',
    enTitle: 'English title',
    koTitle: '한국어 제목',
    date: '날짜',
    datePlaceholder: 'YYYY-MM-DD / YYYY-MM / YYYY',
    targetWork: '대상 작품',
    selectWork: '작품 선택',
    purpose: '용도',
    purposeBehind: '비하인드 (behindSources에 추가)',
    purposePoster: '포스터 (이미지 URL만 poster에 추가)',
    behindHint: '비하인드: 날짜 / 제목 / 출처 / 설명 / 미디어를 유지하며, 작품 비하인드에는 태그가 저장되지 않습니다.',
    posterHint: '포스터: 카드 미디어의 이미지 URL만 작품 poster[]에 추가하며 제목 / 날짜 / 설명 / 태그는 기록하지 않습니다.',
    posterDisabled: ' (이 카드에는 이미지 문자열이 없어 포스터로 쓸 수 없습니다)',
    flatHint: '플랫 분류 대상: 영역 카드 없이 플랫 항목 구조로 바로 기록되며 날짜와 제목은 카드 값을 유지합니다.',
    flatMissingMeta:
      '이 카드에는 날짜 또는 제목이 없어(작품 비하인드 중 날짜가 없는 경우) 플랫 분류로 바로 이동할 수 없습니다. 영역형 분류로 이동해 날짜를 먼저 입력하세요.',
    batchEnter: '일괄 작업',
    batchExit: '일괄 종료',
    batchSelect: '이 카드 선택',
    batchSelected: '{n}장 선택됨',
    batchDelete: '일괄 삭제',
    batchMove: '일괄 분류 변경',
    batchDeleteTitle: '선택 카드 삭제',
    batchDeleteConfirm:
      '선택한 {n}장의 카드를 삭제할까요? JSON 참조만 제거하며 이미지 / 동영상 파일은 삭제하지 않습니다. 비게 된 영역도 함께 제거됩니다.',
    behindBatchDeleteConfirm:
      '선택한 {n}장의 비하인드 카드를 삭제할까요? 소속 작품의 behindSources에서만 제거하며 이미지 / 동영상 파일은 삭제하지 않습니다.',
    batchMoveTitle: '분류 일괄 변경',
    batchMoveSummary: '{n}장 카드 선택됨',
    batchExistingRegionHint:
      '기존 영역으로 이동: 선택 카드의 출처 필드는 해당 영역에 합쳐지며, 플랫 항목 / 비하인드 제목은 각 설명 첫 줄에 합쳐집니다. 영역 제목과 날짜는 유지됩니다.',
    batchNewRegionHint: '새 영역: 선택한 {n}장 카드를 하나의 새 영역으로 모두 이동하며, 영역 제목과 날짜는 아래에서 입력합니다.',
    batchFlatHint: '플랫 분류 대상: 선택한 {n}장 카드를 플랫 항목으로 하나씩 기록하며 각자의 날짜와 제목을 유지합니다.',
    batchFlatMissingMeta:
      '선택 카드 중 날짜 또는 제목이 없는 항목이 있어(작품 비하인드 중 날짜가 없는 경우) 플랫 분류로 이동할 수 없습니다. 영역형 분류를 선택해 날짜를 입력하세요.',
    posterDisabledBatch:
      ' (선택 카드 중 이미지 문자열이 없는 미디어가 있습니다. 동영상 / IG 게시물 개체는 포스터로 쓸 수 없습니다)',
    regionTitle: '영역 수정',
    regionHint: '제목은 한 가지 언어 이상 필요하며, 날짜는 YYYY-MM-DD / YYYY-MM / YYYY 형식의 실제 날짜여야 합니다.',
    editItem: '기타 수정',
    itemTitle: '제목 및 날짜 수정',
    itemHint: '제목은 한 가지 언어 이상 필요하며, 날짜는 YYYY-MM-DD / YYYY-MM / YYYY 형식의 실제 날짜여야 합니다.',
    regionMergeTitle: '영역 병합?',
    mergePrompt: '제목과 날짜가 같은 영역이 이미 있습니다. 병합할까요?',
    mergeHint: '확인하면 현재 영역의 출처 {n}개가 기존 영역에 추가되고 현재 영역 카드는 제거됩니다. 기존 영역의 제목과 날짜는 유지됩니다.',
    mergeConfirm: '병합',
    mergeTitle: '카드 합치기',
    mergeBody:
      '끌어온 카드의 미디어 {n}개를 "{target}" 끝에 추가합니다. 끌어온 카드의 출처·제목·설명은 버려지며 카드는 목록에서 제거됩니다.',
    mergeButton: '병합',
    mergeTargetFallback: '대상 카드',
    loading: '불러오는 중…',
    confirm: '확인',
    cancel: '취소',
    noWorks: '선택할 작품이 없습니다',
    savedDev: '저장됨, 새로고침 중…',
    savedPreview: '데이터 파일에 저장했습니다. preview는 정적 산출물이므로 npm run build 후 새로고침하세요.',
    requestFailed: '요청 실패',
  },
};

/** 解析页面语言（zh / en / ko，默认 zh） */
function resolveLang(): Lang {
  const raw = (document.documentElement.lang || 'zh').toLowerCase().slice(0, 2);
  return raw === 'en' || raw === 'ko' ? raw : 'zh';
}

/** 创建带类名与文本的 DOM 节点 */
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** 按多种语言解析原始标题为三语表单值 */
function toTitleInputs(value: RawTitle): Record<Lang, string> {
  if (typeof value === 'string') return { zh: value, en: '', ko: '' };
  return {
    zh: typeof value?.zh === 'string' ? value.zh : '',
    en: typeof value?.en === 'string' ? value.en : '',
    ko: typeof value?.ko === 'string' ? value.ko : '',
  };
}

/** 按「当前语言 → zh → 首个非空语言」从原始标题取展示文本 */
function pickRawTitle(value: RawTitle, lang: Lang): string {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return '';
  return value[lang] || value.zh || value.en || value.ko || '';
}

/** 服务端错误 payload → 可读错误文本 */
function apiErrorText(data: unknown): string {
  const payload = data as { error?: string; errors?: string[] } | null;
  if (!payload) return '';
  const parts = [payload.error, ...(Array.isArray(payload.errors) ? payload.errors : [])];
  return parts.filter(Boolean).join('\n');
}

/** 服务端返回的业务错误（保留状态码与响应体，供合并冲突等分支判断） */
class ApiError extends Error {
  readonly status: number;
  readonly data: unknown;

  constructor(message: string, status: number, data: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

/** 统一请求封装：校验 HTTP 状态与 `ok` 字段，失败抛出带服务端信息的 Error */
async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new Error('无法连接本地编辑服务（127.0.0.1:4329），请确认已通过 npm run dev / preview 启动');
  }
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // 非 JSON 响应按 HTTP 状态报错
  }
  if (!response.ok || !(data as { ok?: boolean } | null)?.ok) {
    throw new ApiError(apiErrorText(data) || `HTTP ${response.status}`, response.status, data);
  }
  return data as T;
}

/** GET 本地编辑接口 */
function apiGet<T>(path: string): Promise<T> {
  return requestJson<T>(`${API_BASE}${path}`);
}

/** POST 本地编辑接口 */
function apiPost<T>(path: string, body: unknown): Promise<T> {
  return requestJson<T>(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/** 提取异常文本 */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** 弹窗控制器：单例挂载到 body，负责标题/内容/确认按钮/错误提示/关闭 */
class EditModal {
  private readonly root: HTMLDivElement;
  private readonly dialog: HTMLDivElement;
  private readonly titleNode: HTMLHeadingElement;
  private readonly bodyNode: HTMLDivElement;
  private readonly errorNode: HTMLParagraphElement;
  private readonly confirmBtn: HTMLButtonElement;
  private readonly cancelBtn: HTMLButtonElement;
  private readonly closeBtn: HTMLButtonElement;
  private handler: (() => Promise<void> | void) | null = null;
  private confirmEnabled = false;
  private busy = false;
  private texts: (typeof UI_TEXT)[Lang];

  constructor(texts: (typeof UI_TEXT)[Lang]) {
    this.texts = texts;
    this.root = el('div', 'admin-edit-modal');
    this.root.hidden = true;
    const backdrop = el('div', 'admin-edit-modal__backdrop');
    this.dialog = el('div', 'admin-edit-modal__dialog');
    this.closeBtn = el('button', 'admin-edit-modal__close', '×');
    this.closeBtn.type = 'button';
    this.closeBtn.setAttribute('aria-label', 'Close');
    this.titleNode = el('h2', 'admin-edit-modal__title');
    this.bodyNode = el('div', 'admin-edit-modal__body');
    this.errorNode = el('p', 'admin-edit-modal__error');
    this.errorNode.hidden = true;
    const footer = el('div', 'admin-edit-modal__footer');
    this.cancelBtn = el('button', 'admin-edit-btn', texts.cancel);
    this.cancelBtn.type = 'button';
    this.confirmBtn = el('button', 'admin-edit-btn admin-edit-btn--primary', texts.confirm);
    this.confirmBtn.type = 'button';
    footer.append(this.cancelBtn, this.confirmBtn);
    this.dialog.append(this.closeBtn, this.titleNode, this.bodyNode, this.errorNode, footer);
    this.root.append(backdrop, this.dialog);
    document.body.append(this.root);

    backdrop.addEventListener('click', () => {
      if (!this.busy) this.close();
    });
    this.closeBtn.addEventListener('click', () => {
      if (!this.busy) this.close();
    });
    this.cancelBtn.addEventListener('click', () => {
      if (!this.busy) this.close();
    });
    this.confirmBtn.addEventListener('click', () => void this.onConfirm());
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !this.root.hidden && !this.busy) this.close();
    });
    this.syncButtons();
  }

  /** 打开弹窗并重置状态 */
  open(title: string): void {
    this.titleNode.textContent = title;
    this.bodyNode.replaceChildren();
    this.errorNode.hidden = true;
    this.errorNode.textContent = '';
    this.handler = null;
    this.confirmEnabled = false;
    this.busy = false;
    this.setConfirmLabel(this.texts.confirm);
    this.root.hidden = false;
    document.body.classList.add('admin-edit-open');
    this.syncButtons();
  }

  /** 替换弹窗标题（合并确认等状态切换） */
  setTitle(title: string): void {
    this.titleNode.textContent = title;
  }

  /** 替换弹窗正文 */
  setBody(...nodes: Node[]): void {
    this.bodyNode.replaceChildren(...nodes);
  }

  /** 设置确认按钮文案（danger 用于删除） */
  setConfirmLabel(label: string, danger = false): void {
    this.confirmBtn.textContent = label;
    this.confirmBtn.classList.toggle('admin-edit-btn--danger', danger);
  }

  /** 设置确认回调与可用状态（handler 为 null 时禁用确认） */
  setConfirm(handler: (() => Promise<void> | void) | null, enabled: boolean): void {
    this.handler = handler;
    this.confirmEnabled = enabled;
    this.syncButtons();
  }

  /** 显示错误信息 */
  showError(message: string): void {
    this.errorNode.textContent = message;
    this.errorNode.hidden = !message;
  }

  /** 关闭弹窗并恢复页面滚动 */
  close(): void {
    this.root.hidden = true;
    document.body.classList.remove('admin-edit-open');
    this.handler = null;
    this.busy = false;
    this.syncButtons();
  }

  /** 同步按钮禁用态 */
  private syncButtons(): void {
    this.confirmBtn.disabled = this.busy || !this.handler || !this.confirmEnabled;
    this.cancelBtn.disabled = this.busy;
    this.closeBtn.disabled = this.busy;
  }

  /** 点击确认：执行回调，失败时在弹窗内展示错误 */
  private async onConfirm(): Promise<void> {
    if (this.busy || this.confirmBtn.disabled || !this.handler) return;
    this.busy = true;
    this.syncButtons();
    this.showError('');
    try {
      await this.handler();
    } catch (error) {
      this.showError(errorMessage(error));
    } finally {
      this.busy = false;
      this.syncButtons();
    }
  }
}

/** 构造带标签的表单项 */
function field(labelText: string, control: HTMLElement): HTMLLabelElement {
  const label = el('label', 'admin-edit-field');
  label.append(el('span', 'admin-edit-field__label', labelText), control);
  return label;
}

/** 构造文本输入框 */
function textInput(value: string, placeholder = ''): HTMLInputElement {
  const input = el('input', 'admin-edit-input');
  input.type = 'text';
  input.value = value;
  input.autocomplete = 'off';
  if (placeholder) input.placeholder = placeholder;
  return input;
}

/**
 * 初始化本地分类页编辑按钮与弹窗；重复调用安全。
 */
export function initAdminEdit(): void {
  const root = document.querySelector<HTMLElement>('[data-edit-category]');
  if (!root) return;
  if (root.dataset.editInitialized === '1') return;
  const category = root.dataset.editCategory as EditCategory;
  if (!EDIT_CATEGORIES.includes(category)) return;
  root.dataset.editInitialized = '1';

  const lang = resolveLang();
  const L = UI_TEXT[lang];
  const labels = CATEGORY_LABELS[lang];
  const modal = new EditModal(L);
  let purposeUid = 0;
  let toastNode: HTMLDivElement | null = null;
  let toastTimer = 0;
  let modalToken = 0;

  /** 显示底部提示条（preview 保存后提示需重新 build） */
  const showToast = (message: string, duration = 4000): void => {
    if (!toastNode) {
      toastNode = el('div', 'admin-edit-toast');
      toastNode.hidden = true;
      document.body.append(toastNode);
    }
    toastNode.textContent = message;
    toastNode.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      if (toastNode) toastNode.hidden = true;
    }, duration);
  };

  /** 保存成功后的收尾：dev 刷新页面；preview 提示重新 build */
  const afterSaved = (): void => {
    modal.close();
    if (IS_DEV) {
      showToast(L.savedDev);
      window.setTimeout(() => location.reload(), 450);
    } else {
      showToast(L.savedPreview, 8000);
    }
  };

  /**
   * 当前页面生效的年份筛选（仅六类时间线筛选栏页面）。
   * 与 filter.ts 对齐：仅当 hash 中 year=YYYY 且该年份属于页面年份选项时生效；否则返回 null。
   */
  const getActiveYearFilter = (): number | null => {
    // 作品详情页没有筛选栏，不应用年份筛选
    if (category === 'works') return null;
    if (!document.querySelector('[data-year-filter-root]')) return null;
    const raw = new URLSearchParams(location.hash.replace(/^#/, '')).get('year') ?? '';
    if (!/^\d{4}$/.test(raw)) return null;
    const available = Array.from(
      document.querySelectorAll<HTMLButtonElement>('[data-year-option]'),
    ).some((button) => button.dataset.yearOption === raw);
    return available ? Number(raw) : null;
  };

  /** 提交删除 */
  const openDelete = (sourceId: string): void => {
    modalToken += 1;
    modal.open(L.deleteTitle);
    modal.setConfirmLabel(L.deleteButton, true);
    // 作品花絮删除只移除 behindSources 项，使用对应说明文案
    modal.setBody(
      el('p', 'admin-edit-hint', category === 'works' ? L.behindDeleteConfirm : L.deleteConfirm),
    );
    modal.setConfirm(async () => {
      await apiPost('/api/edit/delete', { category, sourceId });
      afterSaved();
    }, true);
  };

  /** 修改分类：一级七分类 + 二级区域 / 作品用途 */
  const openMove = async (sourceId: string): Promise<void> => {
    const currentToken = ++modalToken;
    modal.open(L.moveTitle);
    modal.setBody(el('p', 'admin-edit-loading', L.loading));
    let source: SourceInfo;
    try {
      const result = await apiGet<{ source: SourceInfo }>(
        `/api/edit/source?category=${encodeURIComponent(category)}&sourceId=${encodeURIComponent(sourceId)}`,
      );
      source = result.source;
    } catch (error) {
      if (currentToken === modalToken) modal.showError(errorMessage(error));
      return;
    }
    if (currentToken !== modalToken) return;

    let selected: EditCategory | null = null;
    let secondaryToken = 0;
    const summary = el(
      'p',
      'admin-edit-summary',
      [source.date, pickRawTitle(source.title, lang)].filter(Boolean).join(' · '),
    );
    const categoryHint = el('p', 'admin-edit-hint', L.chooseCategory);
    const categoryGrid = el('div', 'admin-edit-cats');
    const secondary = el('div', 'admin-edit-secondary');
    const categoryButtons = new Map<EditCategory, HTMLButtonElement>();

    /** 提交迁移并收尾 */
    const submitMove = async (targetCategory: EditCategory, target: unknown): Promise<void> => {
      await apiPost('/api/edit/move', { category, sourceId, targetCategory, target });
      afterSaved();
    };

    /** 构建区域型目标：已有区域下拉 + 新建区域表单 */
    const buildBlockTarget = async (
      targetCategory: EditCategory,
      token: number,
    ): Promise<void> => {
      // 每次都从服务端读取最新区块：区域刚改过标题/日期后不能复用旧缓存
      const result = await apiGet<{ blocks: BlockOption[] }>(
        `/api/edit/blocks?category=${encodeURIComponent(targetCategory)}`,
      );
      const blocks = result.blocks;
      if (token !== secondaryToken || currentToken !== modalToken) return;

      // 页面带生效年份筛选时：已有区域仅保留筛选年份 ±1 年内的区块（新建区域不受限）
      const filterYear = getActiveYearFilter();
      const yearRange =
        filterYear === null ? null : { year: filterYear, from: filterYear - 1, to: filterYear + 1 };
      const filtered = blocks
        .filter((block) => {
          // 同分类迁移时排除原区块（移回原处无意义）
          if (
            targetCategory === category &&
            source.originBlock &&
            source.originBlock.entryId === block.entryId &&
            source.originBlock.blockIndex === block.blockIndex
          ) {
            return false;
          }
          if (!yearRange) return true;
          const match = /^(\d{4})/.exec(String(block.date ?? '').trim());
          const blockYear = match ? Number(match[1]) : null;
          return blockYear !== null && blockYear >= yearRange.from && blockYear <= yearRange.to;
        })
        .sort((a, b) => String(b.date).localeCompare(String(a.date)));

      const select = el('select', 'admin-edit-select');
      const placeholder = el('option', undefined, L.targetRegionPlaceholder);
      placeholder.value = '';
      placeholder.disabled = true;
      placeholder.selected = true;
      select.append(placeholder);
      for (const block of filtered) {
        const option = el('option');
        option.value = `${block.entryId}|${block.blockIndex}`;
        option.textContent = `${block.date} · ${pickRawTitle(block.title, lang)}`;
        select.append(option);
      }
      const newOption = el('option', undefined, L.newRegionOption);
      newOption.value = '__new__';
      select.append(newOption);

      // 新建区域标题与日期随卡片原值预填
      const defaults = toTitleInputs(source.title);
      const zhInput = textInput(defaults.zh, L.zhTitle);
      const enInput = textInput(defaults.en, L.enTitle);
      const koInput = textInput(defaults.ko, L.koTitle);
      const dateInput = textInput(source.date ?? '', L.datePlaceholder);
      const hintNode = el('p', 'admin-edit-hint', L.existingRegionHint);

      const newFields = el('div', 'admin-edit-newregion');
      newFields.append(
        el('p', 'admin-edit-label', L.newRegionTitle),
        field(L.zhTitle, zhInput),
        field(L.enTitle, enInput),
        field(L.koTitle, koInput),
        field(L.date, dateInput),
      );

      /** 组装当前区域目标（不完整返回 null） */
      const buildTarget = (): Record<string, unknown> | null => {
        const value = select.value;
        if (!value) return null;
        if (value === '__new__') {
          const title = {
            zh: zhInput.value.trim(),
            en: enInput.value.trim(),
            ko: koInput.value.trim(),
          };
          const date = dateInput.value.trim();
          if (!title.zh && !title.en && !title.ko) return null;
          if (!date) return null;
          return { mode: 'new', title, date };
        }
        const separator = value.indexOf('|');
        if (separator < 0) return null;
        const entryId = value.slice(0, separator);
        const blockIndex = Number(value.slice(separator + 1));
        if (!entryId || !Number.isInteger(blockIndex)) return null;
        return { mode: 'existing', entryId, blockIndex };
      };

      /** 根据区域选择刷新新建表单显隐与确认按钮 */
      const refresh = (): void => {
        const value = select.value;
        newFields.hidden = value !== '__new__';
        const hint = value === '__new__' ? L.newRegionHint : L.existingRegionHint;
        hintNode.textContent = hint;
        const target = buildTarget();
        modal.setConfirm(
          target ? async () => submitMove(targetCategory, target) : null,
          Boolean(target),
        );
      };

      select.addEventListener('change', refresh);
      [zhInput, enInput, koInput, dateInput].forEach((input) => {
        input.addEventListener('input', refresh);
      });

      // 年份筛选生效时在下拉上方说明范围，避免误以为区域缺失
      const yearNote = yearRange
        ? el(
            'p',
            'admin-edit-hint admin-edit-year-filter-hint',
            L.yearRangeHint
              .replace('{year}', String(yearRange.year))
              .replace('{from}', String(yearRange.from))
              .replace('{to}', String(yearRange.to)),
          )
        : null;
      secondary.replaceChildren(
        ...(yearNote ? [yearNote] : []),
        field(L.targetRegion, select),
        newFields,
        hintNode,
      );
      refresh();
    };

    /** 构建作品目标：作品下拉 + 花絮/海报用途 */
    const buildWorksTarget = async (token: number): Promise<void> => {
      // 每次读取最新作品列表（作品海报 / 花絮也可能刚被修改）
      const result = await apiGet<{ works: WorkOption[] }>(
        `/api/edit/works?lang=${encodeURIComponent(lang)}`,
      );
      const works = result.works;
      if (token !== secondaryToken || currentToken !== modalToken) return;
      if (!works.length) {
        secondary.replaceChildren(el('p', 'admin-edit-hint', L.noWorks));
        modal.setConfirm(null, false);
        return;
      }

      const workSelect = el('select', 'admin-edit-select');
      const placeholder = el('option', undefined, L.selectWork);
      placeholder.value = '';
      placeholder.disabled = true;
      placeholder.selected = true;
      workSelect.append(placeholder);
      works.forEach((work) => {
        const option = el('option');
        option.value = work.slug;
        option.textContent = `${work.title} · ${work.date}`;
        workSelect.append(option);
      });

      purposeUid += 1;
      const radioName = `admin-edit-purpose-${purposeUid}`;
      const purposeWrap = el('div', 'admin-edit-purpose');
      const behindLabel = el('label', 'admin-edit-radio');
      const behindRadio = el('input');
      behindRadio.type = 'radio';
      behindRadio.name = radioName;
      behindRadio.value = 'behind';
      behindRadio.checked = true;
      behindLabel.append(behindRadio, document.createTextNode(L.purposeBehind));
      const posterLabel = el('label', 'admin-edit-radio');
      const posterRadio = el('input');
      posterRadio.type = 'radio';
      posterRadio.name = radioName;
      posterRadio.value = 'poster';
      posterRadio.disabled = source.imageCount === 0;
      posterLabel.append(posterRadio, document.createTextNode(L.purposePoster));
      purposeWrap.append(behindLabel, posterLabel);

      const hint = el('p', 'admin-edit-hint', L.behindHint);

      /** 根据作品与用途刷新提示与确认按钮 */
      const refresh = (): void => {
        const purpose = posterRadio.checked ? 'poster' : 'behind';
        hint.textContent =
          purpose === 'poster'
            ? `${L.posterHint}${source.imageCount === 0 ? L.posterDisabled : ''}`
            : L.behindHint;
        if (!workSelect.value) {
          modal.setConfirm(null, false);
          return;
        }
        if (purpose === 'poster' && source.imageCount === 0) {
          modal.setConfirm(null, false);
          return;
        }
        modal.setConfirm(
          async () => submitMove('works', { slug: workSelect.value, purpose }),
          true,
        );
      };

      workSelect.addEventListener('change', refresh);
      behindRadio.addEventListener('change', refresh);
      posterRadio.addEventListener('change', refresh);
      secondary.replaceChildren(
        field(L.targetWork, workSelect),
        el('p', 'admin-edit-label', L.purpose),
        purposeWrap,
        hint,
      );
      refresh();
    };

    /** 构建扁平目标：无二级选择，直接确认；来源缺日期 / 标题（如部分作品花絮）时禁用并提示 */
    const buildFlatTarget = (token: number): void => {
      if (token !== secondaryToken || currentToken !== modalToken) return;
      const titleInputs = toTitleInputs(source.title);
      const hasMeta =
        Boolean(source.date) && Boolean(titleInputs.zh || titleInputs.en || titleInputs.ko);
      if (!hasMeta) {
        secondary.replaceChildren(el('p', 'admin-edit-hint', L.flatMissingMeta));
        modal.setConfirm(null, false);
        return;
      }
      secondary.replaceChildren(el('p', 'admin-edit-hint', L.flatHint));
      modal.setConfirm(async () => submitMove(selected as EditCategory, {}), true);
    };

    /** 选择一级分类后加载对应二级区域 */
    const selectCategory = (next: EditCategory): void => {
      selected = next;
      secondaryToken += 1;
      const token = secondaryToken;
      categoryButtons.forEach((button, key) => {
        button.classList.toggle('is-active', key === next);
      });
      modal.showError('');
      modal.setConfirm(null, false);
      secondary.replaceChildren(el('p', 'admin-edit-loading', L.loading));
      void (async () => {
        try {
          if (BLOCK_CATEGORIES.has(next)) await buildBlockTarget(next, token);
          else if (next === 'works') await buildWorksTarget(token);
          else buildFlatTarget(token);
        } catch (error) {
          if (token === secondaryToken && currentToken === modalToken) {
            modal.showError(errorMessage(error));
          }
        }
      })();
    };

    EDIT_CATEGORIES.forEach((item) => {
      const button = el('button', 'admin-edit-cat', labels[item]);
      button.type = 'button';
      if (item === category) {
        button.append(el('span', 'admin-edit-cat__current', ` · ${L.current}`));
        // 扁平分类自身不可作为目标（相同分类移动无意义）；区域型分类允许同分类换区域
        if (FLAT_CATEGORIES.has(category)) button.disabled = true;
      }
      button.addEventListener('click', () => selectCategory(item));
      categoryButtons.set(item, button);
      categoryGrid.append(button);
    });

    modal.setBody(summary, categoryHint, categoryGrid, secondary);
    modal.setConfirm(null, false);
  };

  /**
   * 三语标题 + 单日期表单（区域与扁平条目共用）：
   * 预填原值，标题至少一种语言非空且日期非空才允许确认，提交回调由调用方提供。
   */
  const mountTitleDateForm = (
    value: { title?: RawTitle; date?: string },
    hintText: string,
    onSubmit: (payload: TitleDatePayload) => Promise<void>,
  ): void => {
    const defaults = toTitleInputs(value.title);
    const zhInput = textInput(defaults.zh, L.zhTitle);
    const enInput = textInput(defaults.en, L.enTitle);
    const koInput = textInput(defaults.ko, L.koTitle);
    const dateInput = textInput(value.date ?? '', L.datePlaceholder);

    /** 校验表单并刷新确认按钮 */
    const refresh = (): void => {
      const title = {
        zh: zhInput.value.trim(),
        en: enInput.value.trim(),
        ko: koInput.value.trim(),
      };
      const date = dateInput.value.trim();
      if (!date || !(title.zh || title.en || title.ko)) {
        modal.setConfirm(null, false);
        return;
      }
      modal.setConfirm(() => onSubmit({ title, date }), true);
    };

    modal.setBody(
      el('p', 'admin-edit-hint', hintText),
      field(L.zhTitle, zhInput),
      field(L.enTitle, enInput),
      field(L.koTitle, koInput),
      field(L.date, dateInput),
    );
    [zhInput, enInput, koInput, dateInput].forEach((input) => {
      input.addEventListener('input', refresh);
    });
    refresh();
  };

  /** 修改区域：三语标题 + 单日期 */
  const openRegion = async (entryId: string, blockIndex: number): Promise<void> => {
    const currentToken = ++modalToken;
    modal.open(L.regionTitle);
    modal.setBody(el('p', 'admin-edit-loading', L.loading));
    let region: RegionInfo;
    try {
      const result = await apiGet<{ region: RegionInfo }>(
        `/api/edit/region?category=${encodeURIComponent(category)}&entryId=${encodeURIComponent(entryId)}&blockIndex=${blockIndex}`,
      );
      region = result.region;
    } catch (error) {
      if (currentToken === modalToken) modal.showError(errorMessage(error));
      return;
    }
    if (currentToken !== modalToken) return;

    /** 提交区域修改；409 同名同时间冲突时切换为「是否合并」确认视图 */
    const submitRegion = async (
      payload: RegionPayload,
      merge: boolean,
    ): Promise<void> => {
      try {
        await apiPost('/api/edit/region', merge ? { ...payload, merge: true } : payload);
        afterSaved();
      } catch (error) {
        if (!merge && error instanceof ApiError && error.status === 409) {
          const data = error.data as RegionConflictData | null;
          if (data?.conflict && data.target) {
            showMergePrompt(payload, data);
            return;
          }
        }
        throw error;
      }
    };

    /** 同名同时间冲突提示：确认后带 merge:true 重发，取消则关闭弹窗 */
    const showMergePrompt = (payload: RegionPayload, data: RegionConflictData): void => {
      const target = data.target;
      const targetText = [target.date, pickRawTitle(target.title, lang)].filter(Boolean).join(' · ');
      modal.setTitle(L.regionMergeTitle);
      modal.setBody(
        el('p', 'admin-edit-conflict-lead', L.mergePrompt),
        el('p', 'admin-edit-summary', targetText),
        el('p', 'admin-edit-hint', L.mergeHint.replace('{n}', String(data.sourceCount ?? ''))),
      );
      modal.setConfirmLabel(L.mergeConfirm);
      modal.setConfirm(() => submitRegion(payload, true), true);
    };

    mountTitleDateForm(region, L.regionHint, (payload) =>
      submitRegion({ category, entryId, blockIndex, ...payload }, false),
    );
  };

  /** 修改扁平条目（路人照 / 日常照）标题与日期 */
  const openItemEdit = async (sourceId: string): Promise<void> => {
    const currentToken = ++modalToken;
    modal.open(L.itemTitle);
    modal.setBody(el('p', 'admin-edit-loading', L.loading));
    let source: SourceInfo;
    try {
      const result = await apiGet<{ source: SourceInfo }>(
        `/api/edit/source?category=${encodeURIComponent(category)}&sourceId=${encodeURIComponent(sourceId)}`,
      );
      source = result.source;
    } catch (error) {
      if (currentToken === modalToken) modal.showError(errorMessage(error));
      return;
    }
    if (currentToken !== modalToken) return;
    mountTitleDateForm(source, L.itemHint, async ({ title, date }) => {
      await apiPost('/api/edit/item', { category, sourceId, title, date });
      afterSaved();
    });
  };

  /** 批量模式状态与控件 / 勾选框引用（v4.32） */
  let batchOpen = false;
  const batchSelected = new Set<string>();
  const batchInputs = new Map<string, HTMLInputElement>();
  let batchToggleBtn: HTMLButtonElement | null = null;
  let batchBarNode: HTMLDivElement | null = null;
  let batchCountNode: HTMLSpanElement | null = null;
  let batchDeleteBtn: HTMLButtonElement | null = null;
  let batchMoveBtn: HTMLButtonElement | null = null;

  const batchCellSelector =
    category === 'works' ? '.behind-cell[data-behind-cell]' : '.media-grid__cell[data-source-id]';

  /** 取卡片对应的 sourceId（作品花絮 / 时间线卡片） */
  const cellSourceId = (cell: HTMLElement): string =>
    category === 'works' ? (cell.dataset.behindCell ?? '') : (cell.dataset.sourceId ?? '');

  /** 同步批量栏选择数与按钮禁用态 */
  const syncBatchBar = (): void => {
    const count = batchSelected.size;
    if (batchCountNode) batchCountNode.textContent = L.batchSelected.replace('{n}', String(count));
    if (batchDeleteBtn) batchDeleteBtn.disabled = count === 0;
    if (batchMoveBtn) batchMoveBtn.disabled = count === 0;
  };

  /** 同步单卡勾选状态、集合与橙色描边 */
  const setBatchChecked = (sourceId: string, checked: boolean): void => {
    if (checked) batchSelected.add(sourceId);
    else batchSelected.delete(sourceId);
    const input = batchInputs.get(sourceId);
    if (input) {
      input.checked = checked;
      input
        .closest<HTMLElement>(batchCellSelector)
        ?.classList.toggle('is-batch-selected', checked);
    }
    syncBatchBar();
  };

  /** 按 DOM 顺序收集当前已勾选的 sourceId（含被筛选隐藏但已勾选的卡片） */
  const getSelectedBatchIds = (): string[] => {
    const ids: string[] = [];
    root.querySelectorAll<HTMLInputElement>('.admin-batch__checkbox:checked').forEach((input) => {
      const id = input.dataset.batchCheck;
      if (id) ids.push(id);
    });
    return ids;
  };

  /** 构造单卡勾选框（批量模式显示；点击不冒泡到媒体弹窗委托） */
  const createBatchCheck = (sourceId: string): HTMLLabelElement => {
    const label = el('label', 'admin-batch-check');
    label.title = L.batchSelect;
    const input = el('input', 'admin-batch__checkbox');
    input.type = 'checkbox';
    input.dataset.batchCheck = sourceId;
    input.setAttribute('aria-label', L.batchSelect);
    input.addEventListener('change', () => setBatchChecked(sourceId, input.checked));
    label.addEventListener('click', (event) => event.stopPropagation());
    label.append(input);
    batchInputs.set(sourceId, input);
    return label;
  };

  /** 进入 / 退出批量操作模式；退出时清空选择并恢复单卡按钮 */
  const setBatchMode = (open: boolean): void => {
    if (open) cleanupDragSession();
    batchOpen = open;
    document.body.classList.toggle('admin-batch-open', open);
    if (batchToggleBtn) {
      const label = open ? L.batchExit : L.batchEnter;
      batchToggleBtn.textContent = label;
      batchToggleBtn.title = label;
      batchToggleBtn.classList.toggle('is-active', open);
      batchToggleBtn.setAttribute('aria-pressed', String(open));
    }
    if (batchBarNode) batchBarNode.hidden = !open;
    if (!open) {
      batchSelected.clear();
      batchInputs.forEach((input) => {
        input.checked = false;
        input.closest<HTMLElement>(batchCellSelector)?.classList.remove('is-batch-selected');
      });
    }
    syncBatchBar();
  };

  /** 批量删除：确认弹窗后一次提交全部所选 sourceIds */
  const openBatchDelete = (): void => {
    const ids = getSelectedBatchIds();
    if (!ids.length) return;
    modalToken += 1;
    modal.open(L.batchDeleteTitle);
    modal.setConfirmLabel(L.deleteButton, true);
    const template = category === 'works' ? L.behindBatchDeleteConfirm : L.batchDeleteConfirm;
    modal.setBody(el('p', 'admin-edit-hint', template.replace('{n}', String(ids.length))));
    modal.setConfirm(async () => {
      await apiPost('/api/edit/batch-delete', { category, sourceIds: ids });
      // preview 不刷新时也要退出批量，避免继续操作旧 DOM
      setBatchMode(false);
      afterSaved();
    }, true);
  };

  /**
   * 批量改分类：并发读取所选卡片元数据，7 分类与二级目标规则与单卡一致，
   * 并按整批约束（区域年份 ±1、同源区域排除、海报全含图、扁平全有日期标题）。
   */
  const openBatchMove = async (): Promise<void> => {
    const ids = getSelectedBatchIds();
    if (!ids.length) return;
    const currentToken = ++modalToken;
    modal.open(L.batchMoveTitle);
    modal.setBody(el('p', 'admin-edit-loading', L.loading));
    let sources: SourceInfo[];
    try {
      sources = await Promise.all(
        ids.map(async (id) => {
          const result = await apiGet<{ source: SourceInfo }>(
            `/api/edit/source?category=${encodeURIComponent(category)}&sourceId=${encodeURIComponent(id)}`,
          );
          return result.source;
        }),
      );
    } catch (error) {
      if (currentToken === modalToken) modal.showError(errorMessage(error));
      return;
    }
    if (currentToken !== modalToken) return;

    let selected: EditCategory | null = null;
    let secondaryToken = 0;
    const summary = el(
      'p',
      'admin-edit-summary',
      L.batchMoveSummary.replace('{n}', String(ids.length)),
    );
    const categoryHint = el('p', 'admin-edit-hint', L.chooseCategory);
    const categoryGrid = el('div', 'admin-edit-cats');
    const secondary = el('div', 'admin-edit-secondary');
    const categoryButtons = new Map<EditCategory, HTMLButtonElement>();

    /** 提交批量迁移并收尾 */
    const submitBatchMove = async (
      targetCategory: EditCategory,
      target: unknown,
    ): Promise<void> => {
      await apiPost('/api/edit/batch-move', { category, sourceIds: ids, targetCategory, target });
      setBatchMode(false);
      afterSaved();
    };

    /** 区域型目标：已有区域（年份 ±1 + 整批同源排除）+ 新建区域（空白必填表单） */
    const buildBlockTarget = async (
      targetCategory: EditCategory,
      token: number,
    ): Promise<void> => {
      const result = await apiGet<{ blocks: BlockOption[] }>(
        `/api/edit/blocks?category=${encodeURIComponent(targetCategory)}`,
      );
      const blocks = result.blocks;
      if (token !== secondaryToken || currentToken !== modalToken) return;

      const filterYear = getActiveYearFilter();
      const yearRange =
        filterYear === null ? null : { year: filterYear, from: filterYear - 1, to: filterYear + 1 };
      /** 同分类且整批卡片全部来自同一原区块时才排除该区块 */
      const isSameBatchOrigin = (block: BlockOption): boolean =>
        targetCategory === category &&
        sources.length > 0 &&
        sources.every(
          (item) =>
            item.originBlock !== null &&
            item.originBlock.entryId === block.entryId &&
            item.originBlock.blockIndex === block.blockIndex,
        );
      const filtered = blocks
        .filter((block) => {
          if (isSameBatchOrigin(block)) return false;
          if (!yearRange) return true;
          const match = /^(\d{4})/.exec(String(block.date ?? '').trim());
          const blockYear = match ? Number(match[1]) : null;
          return blockYear !== null && blockYear >= yearRange.from && blockYear <= yearRange.to;
        })
        .sort((a, b) => String(b.date).localeCompare(String(a.date)));

      const select = el('select', 'admin-edit-select');
      const placeholder = el('option', undefined, L.targetRegionPlaceholder);
      placeholder.value = '';
      placeholder.disabled = true;
      placeholder.selected = true;
      select.append(placeholder);
      for (const block of filtered) {
        const option = el('option');
        option.value = `${block.entryId}|${block.blockIndex}`;
        option.textContent = `${block.date} · ${pickRawTitle(block.title, lang)}`;
        select.append(option);
      }
      const newOption = el('option', undefined, L.newRegionOption);
      newOption.value = '__new__';
      select.append(newOption);

      // 批量新建区域：多张卡片无共同标题 / 日期，表单留空必填
      const zhInput = textInput('', L.zhTitle);
      const enInput = textInput('', L.enTitle);
      const koInput = textInput('', L.koTitle);
      const dateInput = textInput('', L.datePlaceholder);
      const hintNode = el('p', 'admin-edit-hint', L.batchExistingRegionHint);

      const newFields = el('div', 'admin-edit-newregion');
      newFields.append(
        el('p', 'admin-edit-label', L.newRegionTitle),
        field(L.zhTitle, zhInput),
        field(L.enTitle, enInput),
        field(L.koTitle, koInput),
        field(L.date, dateInput),
      );

      /** 组装当前区域目标（不完整返回 null） */
      const buildTarget = (): Record<string, unknown> | null => {
        const value = select.value;
        if (!value) return null;
        if (value === '__new__') {
          const title = {
            zh: zhInput.value.trim(),
            en: enInput.value.trim(),
            ko: koInput.value.trim(),
          };
          const date = dateInput.value.trim();
          if (!title.zh && !title.en && !title.ko) return null;
          if (!date) return null;
          return { mode: 'new', title, date };
        }
        const separator = value.indexOf('|');
        if (separator < 0) return null;
        const entryId = value.slice(0, separator);
        const blockIndex = Number(value.slice(separator + 1));
        if (!entryId || !Number.isInteger(blockIndex)) return null;
        return { mode: 'existing', entryId, blockIndex };
      };

      /** 根据区域选择刷新新建表单显隐、提示与确认按钮 */
      const refresh = (): void => {
        const isNew = select.value === '__new__';
        newFields.hidden = !isNew;
        hintNode.textContent = isNew
          ? L.batchNewRegionHint.replace('{n}', String(ids.length))
          : L.batchExistingRegionHint;
        const target = buildTarget();
        modal.setConfirm(
          target ? async () => submitBatchMove(targetCategory, target) : null,
          Boolean(target),
        );
      };

      select.addEventListener('change', refresh);
      [zhInput, enInput, koInput, dateInput].forEach((input) => {
        input.addEventListener('input', refresh);
      });

      const yearNote = yearRange
        ? el(
            'p',
            'admin-edit-hint admin-edit-year-filter-hint',
            L.yearRangeHint
              .replace('{year}', String(yearRange.year))
              .replace('{from}', String(yearRange.from))
              .replace('{to}', String(yearRange.to)),
          )
        : null;
      secondary.replaceChildren(
        ...(yearNote ? [yearNote] : []),
        field(L.targetRegion, select),
        newFields,
        hintNode,
      );
      refresh();
    };

    /** 作品目标：作品下拉 + 花絮 / 海报用途（海报要求每张所选卡片都有图片字符串） */
    const buildWorksTarget = async (token: number): Promise<void> => {
      const result = await apiGet<{ works: WorkOption[] }>(
        `/api/edit/works?lang=${encodeURIComponent(lang)}`,
      );
      const works = result.works;
      if (token !== secondaryToken || currentToken !== modalToken) return;
      if (!works.length) {
        secondary.replaceChildren(el('p', 'admin-edit-hint', L.noWorks));
        modal.setConfirm(null, false);
        return;
      }

      const workSelect = el('select', 'admin-edit-select');
      const placeholder = el('option', undefined, L.selectWork);
      placeholder.value = '';
      placeholder.disabled = true;
      placeholder.selected = true;
      workSelect.append(placeholder);
      works.forEach((work) => {
        const option = el('option');
        option.value = work.slug;
        option.textContent = `${work.title} · ${work.date}`;
        workSelect.append(option);
      });

      purposeUid += 1;
      const radioName = `admin-edit-purpose-${purposeUid}`;
      const purposeWrap = el('div', 'admin-edit-purpose');
      const behindLabel = el('label', 'admin-edit-radio');
      const behindRadio = el('input');
      behindRadio.type = 'radio';
      behindRadio.name = radioName;
      behindRadio.value = 'behind';
      behindRadio.checked = true;
      behindLabel.append(behindRadio, document.createTextNode(L.purposeBehind));
      const posterLabel = el('label', 'admin-edit-radio');
      const posterRadio = el('input');
      posterRadio.type = 'radio';
      posterRadio.name = radioName;
      posterRadio.value = 'poster';
      const posterAllowed = sources.every((item) => item.imageCount > 0);
      posterRadio.disabled = !posterAllowed;
      posterLabel.append(posterRadio, document.createTextNode(L.purposePoster));
      purposeWrap.append(behindLabel, posterLabel);

      const hint = el('p', 'admin-edit-hint', L.behindHint);

      /** 根据作品与用途刷新提示与确认按钮 */
      const refresh = (): void => {
        const purpose = posterRadio.checked ? 'poster' : 'behind';
        hint.textContent =
          purpose === 'poster'
            ? `${L.posterHint}${posterAllowed ? '' : L.posterDisabledBatch}`
            : L.behindHint;
        if (!workSelect.value) {
          modal.setConfirm(null, false);
          return;
        }
        if (purpose === 'poster' && !posterAllowed) {
          modal.setConfirm(null, false);
          return;
        }
        modal.setConfirm(
          async () => submitBatchMove('works', { slug: workSelect.value, purpose }),
          true,
        );
      };

      workSelect.addEventListener('change', refresh);
      behindRadio.addEventListener('change', refresh);
      posterRadio.addEventListener('change', refresh);
      secondary.replaceChildren(
        field(L.targetWork, workSelect),
        el('p', 'admin-edit-label', L.purpose),
        purposeWrap,
        hint,
      );
      refresh();
    };

    /** 扁平目标：要求所选每张卡片都有 date 与 title，否则禁用并提示 */
    const buildFlatTarget = (token: number): void => {
      if (token !== secondaryToken || currentToken !== modalToken) return;
      const allHaveMeta = sources.every((item) => {
        const titleInputs = toTitleInputs(item.title);
        return Boolean(item.date) && Boolean(titleInputs.zh || titleInputs.en || titleInputs.ko);
      });
      if (!allHaveMeta) {
        secondary.replaceChildren(el('p', 'admin-edit-hint', L.batchFlatMissingMeta));
        modal.setConfirm(null, false);
        return;
      }
      secondary.replaceChildren(
        el('p', 'admin-edit-hint', L.batchFlatHint.replace('{n}', String(ids.length))),
      );
      modal.setConfirm(async () => submitBatchMove(selected as EditCategory, {}), true);
    };

    /** 选择一级分类后加载对应二级区域 */
    const selectCategory = (next: EditCategory): void => {
      selected = next;
      secondaryToken += 1;
      const token = secondaryToken;
      categoryButtons.forEach((button, key) => {
        button.classList.toggle('is-active', key === next);
      });
      modal.showError('');
      modal.setConfirm(null, false);
      secondary.replaceChildren(el('p', 'admin-edit-loading', L.loading));
      void (async () => {
        try {
          if (BLOCK_CATEGORIES.has(next)) await buildBlockTarget(next, token);
          else if (next === 'works') await buildWorksTarget(token);
          else buildFlatTarget(token);
        } catch (error) {
          if (token === secondaryToken && currentToken === modalToken) {
            modal.showError(errorMessage(error));
          }
        }
      })();
    };

    EDIT_CATEGORIES.forEach((item) => {
      const button = el('button', 'admin-edit-cat', labels[item]);
      button.type = 'button';
      if (item === category) {
        button.append(el('span', 'admin-edit-cat__current', ` · ${L.current}`));
        // 扁平分类不可作为自身目标；区域型与作品源允许同分类选其他目标
        if (FLAT_CATEGORIES.has(category)) button.disabled = true;
      }
      button.addEventListener('click', () => selectCategory(item));
      categoryButtons.set(item, button);
      categoryGrid.append(button);
    });

    modal.setBody(summary, categoryHint, categoryGrid, secondary);
    modal.setConfirm(null, false);
  };

  /** 构造卡片右上角操作按钮：删除 + 改分类；扁平分类追加「改其他」（v4.29） */
  const createCardActions = (sourceId: string): HTMLElement => {
    const actions = el('div', 'admin-edit__actions');
    const deleteBtn = el('button', 'admin-edit__btn', L.delete);
    deleteBtn.type = 'button';
    deleteBtn.title = L.delete;
    deleteBtn.addEventListener('click', (event) => {
      // 阻止冒泡到媒体弹窗的点击委托
      event.preventDefault();
      event.stopPropagation();
      openDelete(sourceId);
    });
    const moveBtn = el('button', 'admin-edit__btn', L.move);
    moveBtn.type = 'button';
    moveBtn.title = L.move;
    moveBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      void openMove(sourceId);
    });
    actions.append(deleteBtn, moveBtn);
    // 仅扁平分类（路人照 / 日常照）追加「改其他」：修改该卡片自身的标题与时间
    if (FLAT_CATEGORIES.has(category)) {
      const itemBtn = el('button', 'admin-edit__btn', L.editItem);
      itemBtn.type = 'button';
      itemBtn.title = L.editItem;
      itemBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        void openItemEdit(sourceId);
      });
      actions.append(itemBtn);
    }
    return actions;
  };

  /** 给卡片补注入批量勾选框（若尚未注入） */
  const ensureBatchCheck = (cell: HTMLElement, sourceId: string): void => {
    if (!cell.querySelector(':scope > .admin-batch-check')) cell.append(createBatchCheck(sourceId));
  };

  // 分类页卡片（卡片外层单元格已带 data-source-id；单卡操作与批量勾选框一并注入）
  root.querySelectorAll<HTMLElement>('.media-grid__cell[data-source-id]').forEach((cell) => {
    const sourceId = cell.dataset.sourceId;
    if (!sourceId) return;
    if (!cell.querySelector(':scope > .admin-edit__actions')) cell.append(createCardActions(sourceId));
    ensureBatchCheck(cell, sourceId);
  });

  // 作品详情页花絮卡片（v4.30：包装单元格带 data-behind-cell，值为 `${slug}-b${index}`）
  if (category === 'works') {
    root.querySelectorAll<HTMLElement>('.behind-cell[data-behind-cell]').forEach((cell) => {
      const sourceId = cell.dataset.behindCell;
      if (!sourceId) return;
      if (!cell.querySelector(':scope > .admin-edit__actions')) cell.append(createCardActions(sourceId));
      ensureBatchCheck(cell, sourceId);
    });
  }

  // 区域卡片标题旁「修改」按钮
  root.querySelectorAll<HTMLElement>('.date-group[data-entry-id]').forEach((group) => {
    const titleNode = group.querySelector<HTMLElement>('.date-group__title');
    const entryId = group.dataset.entryId;
    const blockIndex = Number(group.dataset.blockIndex);
    if (!titleNode || !entryId || !Number.isInteger(blockIndex)) return;
    if (titleNode.querySelector(':scope > .admin-edit__region-btn')) return;
    const editBtn = el('button', 'admin-edit__region-btn', L.editRegion);
    editBtn.type = 'button';
    editBtn.title = L.editRegion;
    editBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      void openRegion(entryId, blockIndex);
    });
    titleNode.append(editBtn);
  });

  // 批量操作入口与底部操作栏（v4.32：仅当页面存在可编辑卡片时注入）
  if (root.querySelector(batchCellSelector)) {
    batchToggleBtn = el('button', 'admin-batch-toggle', L.batchEnter);
    batchToggleBtn.type = 'button';
    batchToggleBtn.title = L.batchEnter;
    batchToggleBtn.setAttribute('aria-pressed', 'false');
    batchToggleBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      setBatchMode(!batchOpen);
    });
    const host =
      category === 'works'
        ? root.querySelector<HTMLElement>('.behind__tools') ??
          root.querySelector<HTMLElement>('.behind__head')
        : root.querySelector<HTMLElement>('.category-view__header');
    host?.append(batchToggleBtn);

    batchBarNode = el('div', 'admin-batch-bar');
    batchBarNode.hidden = true;
    batchCountNode = el('span', 'admin-batch-bar__count');
    batchDeleteBtn = el('button', 'admin-edit-btn admin-batch-btn', L.batchDelete);
    batchDeleteBtn.type = 'button';
    batchDeleteBtn.addEventListener('click', () => openBatchDelete());
    batchMoveBtn = el('button', 'admin-edit-btn admin-batch-btn admin-edit-btn--primary', L.batchMove);
    batchMoveBtn.type = 'button';
    batchMoveBtn.addEventListener('click', () => void openBatchMove());
    const exitBtn = el('button', 'admin-edit-btn admin-batch-btn', L.batchExit);
    exitBtn.type = 'button';
    exitBtn.addEventListener('click', () => setBatchMode(false));
    batchBarNode.append(batchCountNode, batchDeleteBtn, batchMoveBtn, exitBtn);
    document.body.append(batchBarNode);
    syncBatchBar();
  }

  // ---------- 卡片拖拽合入（v4.34）：Pointer Events 整卡拖拽 + 确认后调用 /api/edit/merge ----------
  const DRAG_THRESHOLD = 6;
  const CLICK_SUPPRESS_MS = 300;
  const AUTO_SCROLL_EDGE = 80;
  const AUTO_SCROLL_MAX = 12;

  interface DragSession {
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    sourceCell: HTMLElement;
    sourceId: string;
    sourceBadge: string;
    dragging: boolean;
  }

  let dragSession: DragSession | null = null;
  let dropTargetCell: HTMLElement | null = null;
  let ghostNode: HTMLDivElement | null = null;
  let dragRafId = 0;
  let suppressClickUntil = 0;

  /** 判断单元格当前是否可见且非待加载态（筛选 / 懒加载隐藏卡片不可作为落点） */
  const isCellVisible = (cell: HTMLElement): boolean =>
    cell.isConnected &&
    !cell.hidden &&
    !cell.classList.contains('is-pending') &&
    cell.getClientRects().length > 0;

  /** 按落点单元格推导确认弹窗展示的目标名称（区块标题 / 扁平标题 / 花絮日期·标题） */
  const getMergeTargetName = (cell: HTMLElement): string => {
    let text = '';
    if (category === 'works') {
      const dateText = cell.querySelector('.behind-card__date')?.textContent?.trim() ?? '';
      const titleText = cell.querySelector('.behind-card__title')?.textContent?.trim() ?? '';
      text = [dateText, titleText].filter(Boolean).join(' · ');
    } else {
      const group = cell.closest('.date-group');
      const groupTitle = group?.querySelector('.date-group__title');
      if (groupTitle) {
        // 克隆后剔除注入的「修改」按钮文字，避免污染区块标题
        const clone = groupTitle.cloneNode(true) as HTMLElement;
        clone.querySelectorAll('.admin-edit__region-btn').forEach((node) => node.remove());
        text = clone.textContent?.trim() ?? '';
      } else {
        text = cell.querySelector('.media-card__title')?.textContent?.trim() ?? '';
      }
    }
    return text || L.mergeTargetFallback;
  };

  /** 打开卡片合并确认弹窗：确认后 POST /api/edit/merge 并走 afterSaved() 收尾 */
  const openMergeConfirm = (
    sourceId: string,
    sourceBadge: string,
    targetCell: HTMLElement,
  ): void => {
    const targetId = cellSourceId(targetCell);
    if (!sourceId || !targetId || sourceId === targetId) return;
    const currentToken = ++modalToken;
    const targetName = getMergeTargetName(targetCell);
    const renderBody = (count: number): void => {
      modal.setBody(
        el('p', 'admin-edit-hint', L.mergeBody.replace('{n}', String(count)).replace('{target}', targetName)),
      );
    };
    // 先用卡片角标估算，随后从服务端取精确 media.length 刷新正文（多帖 IG 汇总角标可能大于 media.length）
    const badgeMatch = /\d+/.exec(sourceBadge);
    const estimatedCount = badgeMatch ? Math.max(1, Number(badgeMatch[0])) : 1;
    modal.open(L.mergeTitle);
    modal.setConfirmLabel(L.mergeButton, true);
    renderBody(estimatedCount);
    modal.setConfirm(async () => {
      await apiPost('/api/edit/merge', { category, sourceId, targetId });
      afterSaved();
    }, true);

    void (async () => {
      try {
        const result = await apiGet<{ source: SourceInfo }>(
          `/api/edit/source?category=${encodeURIComponent(category)}&sourceId=${encodeURIComponent(sourceId)}`,
        );
        if (currentToken === modalToken && result.source?.mediaCount > 0) {
          renderBody(result.source.mediaCount);
        }
      } catch {
        // 预估数量兜底即可；过期数据由提交合并时服务端 404 / 校验拦截并在弹窗内报错
      }
    })();
  };

  /** 清理拖拽浮层、高亮类、body 状态类与 rAF（不触发任何请求或弹窗） */
  function cleanupDragSession(): void {
    if (ghostNode) {
      ghostNode.remove();
      ghostNode = null;
    }
    if (dropTargetCell) {
      dropTargetCell.classList.remove('is-drop-target');
      dropTargetCell = null;
    }
    if (dragSession) {
      dragSession.sourceCell.classList.remove('is-dragging');
    }
    dragSession = null;
    document.body.classList.remove('admin-drag-active');
    if (dragRafId) {
      window.cancelAnimationFrame(dragRafId);
      dragRafId = 0;
    }
  }

  /** 创建源卡缩略图 + 角标的跟随浮层并立即放置到指针处 */
  const buildDragGhost = (session: DragSession): void => {
    const rect = session.sourceCell.getBoundingClientRect();
    ghostNode = el('div', 'admin-drag-ghost');
    // 浮层缩至源卡宽度的 70%，居中跟随鼠标时保留目标卡四周完整高亮描边可见
    ghostNode.style.width = `${Math.max(96, Math.round(rect.width * 0.7))}px`;
    const img = el('img', 'admin-drag-ghost__img');
    img.alt = '';
    img.draggable = false;
    img.referrerPolicy = 'no-referrer';
    const sourceImg = session.sourceCell.querySelector('img');
    const thumb =
      sourceImg && sourceImg.src && !sourceImg.src.startsWith('data:')
        ? sourceImg.src
        : (sourceImg?.dataset.src ?? sourceImg?.src ?? '');
    if (thumb) img.src = thumb;
    ghostNode.append(img);
    if (session.sourceBadge) {
      ghostNode.append(el('span', 'admin-drag-ghost__badge', session.sourceBadge));
    }
    document.body.append(ghostNode);
    // 创建当帧立即定位到鼠标中心，避免首帧停留在 (0,0) 左上角闪现
    placeDragGhost(session.lastX, session.lastY);
  };

  /** 将 ghost 几何中心对齐鼠标指针（距视口四边至少 8px 内收敛），保持抓取锚点在卡片中心 */
  const placeDragGhost = (x: number, y: number): void => {
    if (!ghostNode) return;
    const width = ghostNode.offsetWidth || 200;
    const height = ghostNode.offsetHeight || Math.round(width * 0.625);
    const left = Math.min(
      Math.max(8, window.innerWidth - width - 8),
      Math.max(8, x - width / 2),
    );
    const top = Math.min(
      Math.max(8, window.innerHeight - height - 8),
      Math.max(8, y - height / 2),
    );
    ghostNode.style.left = `${Math.round(left)}px`;
    ghostNode.style.top = `${Math.round(top)}px`;
  };

  /** 在指针位置更新唯一 .is-drop-target 候选（排除自身、隐藏卡片与懒加载待解锁卡片） */
  const updateDropTarget = (x: number, y: number): void => {
    const session = dragSession;
    if (!session) return;
    const hit = document.elementFromPoint(x, y) as HTMLElement | null;
    const candidate = hit?.closest<HTMLElement>(batchCellSelector) ?? null;
    let next: HTMLElement | null = null;
    if (
      candidate &&
      root.contains(candidate) &&
      candidate !== session.sourceCell &&
      isCellVisible(candidate) &&
      cellSourceId(candidate) !== session.sourceId
    ) {
      next = candidate;
    }
    if (next !== dropTargetCell) {
      dropTargetCell?.classList.remove('is-drop-target');
      dropTargetCell = next;
      dropTargetCell?.classList.add('is-drop-target');
    }
  };

  /** 根据指针到视口上下边缘距离计算逐帧自动滚动步长（最大约 12px/帧） */
  const computeAutoScrollStep = (y: number): number => {
    const vh = window.innerHeight;
    if (y <= AUTO_SCROLL_EDGE) {
      const ratio = Math.min(1, Math.max(0.2, (AUTO_SCROLL_EDGE - y) / AUTO_SCROLL_EDGE + 0.2));
      return window.scrollY > 0 ? -Math.ceil(AUTO_SCROLL_MAX * ratio) : 0;
    }
    if (y >= vh - AUTO_SCROLL_EDGE) {
      const maxScroll = document.documentElement.scrollHeight - vh;
      const ratio = Math.min(
        1,
        Math.max(0.2, (y - (vh - AUTO_SCROLL_EDGE)) / AUTO_SCROLL_EDGE + 0.2),
      );
      return window.scrollY < maxScroll ? Math.ceil(AUTO_SCROLL_MAX * ratio) : 0;
    }
    return 0;
  };

  /** 逐帧刷新 ghost 位置、边缘自动滚动与落点命中（rAF 节流，退出拖拽即停止自调度） */
  const tickDrag = (): void => {
    dragRafId = 0;
    const session = dragSession;
    if (!session || !session.dragging) return;
    placeDragGhost(session.lastX, session.lastY);
    const step = computeAutoScrollStep(session.lastY);
    if (step !== 0) window.scrollBy(0, step);
    updateDropTarget(session.lastX, session.lastY);
    dragRafId = window.requestAnimationFrame(tickDrag);
  };

  /** root 捕获阶段 pointerdown：记录拖拽候选（批量模式、修饰键、操作按钮、非鼠标一律忽略） */
  const onDragPointerDown = (event: PointerEvent): void => {
    if (
      event.button !== 0 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.pointerType !== 'mouse'
    ) {
      return;
    }
    if (batchOpen || dragSession) return;
    const target = event.target as HTMLElement | null;
    if (!target || target.closest('.admin-edit__actions, .admin-batch-check, a')) return;
    const cell = target.closest<HTMLElement>(batchCellSelector);
    if (!cell || !root.contains(cell) || !isCellVisible(cell)) return;
    const sourceId = cellSourceId(cell);
    if (!sourceId) return;
    dragSession = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      sourceCell: cell,
      sourceId,
      sourceBadge:
        cell.querySelector('.media-card__badge, .behind-card__badge')?.textContent?.trim() ?? '',
      dragging: false,
    };
  };

  /** window pointermove：位移 > 6px 才进入拖拽态，随后由 rAF 接管浮层与命中更新 */
  const onDragPointerMove = (event: PointerEvent): void => {
    const session = dragSession;
    if (!session || event.pointerId !== session.pointerId) return;
    // 鼠标在窗口外松开等导致 pointerup 丢失时，buttons 不含主键即立即清理会话
    if (!(event.buttons & 1)) {
      cleanupDragSession();
      return;
    }
    session.lastX = event.clientX;
    session.lastY = event.clientY;
    if (!session.dragging) {
      if (Math.hypot(event.clientX - session.startX, event.clientY - session.startY) <= DRAG_THRESHOLD) {
        return;
      }
      session.dragging = true;
      document.body.classList.add('admin-drag-active');
      session.sourceCell.classList.add('is-dragging');
      buildDragGhost(session);
      updateDropTarget(event.clientX, event.clientY);
      dragRafId = window.requestAnimationFrame(tickDrag);
    }
  };

  /** window pointerup：未进入拖拽按普通点击放行；已进入拖拽则取消或弹确认框，并抑制 300ms 内 click */
  const onDragPointerUp = (event: PointerEvent): void => {
    const session = dragSession;
    if (!session || event.pointerId !== session.pointerId) return;
    const wasDragging = session.dragging;
    const targetCell = wasDragging ? dropTargetCell : null;
    const { sourceId, sourceBadge } = session;
    cleanupDragSession();
    if (!wasDragging) return;
    suppressClickUntil = performance.now() + CLICK_SUPPRESS_MS;
    if (targetCell && root.contains(targetCell) && isCellVisible(targetCell)) {
      openMergeConfirm(sourceId, sourceBadge, targetCell);
    }
  };

  /** pointercancel / window 失焦统一取消拖拽，不发起请求 */
  const onDragAbort = (): void => {
    cleanupDragSession();
  };

  /** 拖拽过程中按 Escape 取消（捕获阶段拦截，避免与页面其他 Esc 行为叠加） */
  const onDragKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && dragSession) {
      event.preventDefault();
      event.stopPropagation();
      cleanupDragSession();
    }
  };

  /** root 捕获阶段 click 抑制：拖拽松手后 300ms 内阻止打开媒体弹窗或触发卡片点击委托 */
  const onDragSuppressClick = (event: MouseEvent): void => {
    if (performance.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };

  root.addEventListener('pointerdown', onDragPointerDown, true);
  window.addEventListener('pointermove', onDragPointerMove);
  window.addEventListener('pointerup', onDragPointerUp, true);
  window.addEventListener('pointercancel', onDragAbort);
  window.addEventListener('blur', onDragAbort);
  window.addEventListener('keydown', onDragKeyDown, true);
  root.addEventListener('click', onDragSuppressClick, true);
  // 原生图片拖影拦截：卡片候选或拖拽态下一律阻止 HTML5 原生拖拽，避免浏览器接管后续 pointermove
  root.addEventListener('dragstart', (event) => {
    const target = event.target as HTMLElement | null;
    if (dragSession || target?.closest(batchCellSelector)) event.preventDefault();
  });

  // 批量模式下点击卡片切换勾选并拦截媒体弹窗（捕获阶段先于卡片 / 文档点击委托）
  root.addEventListener(
    'click',
    (event) => {
      if (!batchOpen) return;
      const target = event.target as HTMLElement | null;
      if (!target || target.closest('.admin-batch-check')) return;
      const cell = target.closest<HTMLElement>(batchCellSelector);
      if (!cell) return;
      event.preventDefault();
      event.stopPropagation();
      const sourceId = cellSourceId(cell);
      const input = sourceId ? batchInputs.get(sourceId) : undefined;
      if (!input) return;
      setBatchChecked(sourceId, !input.checked);
    },
    true,
  );
}
