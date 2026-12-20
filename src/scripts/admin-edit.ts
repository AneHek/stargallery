/**
 * 本地 dev/preview 卡片与区域编辑（v4.26，v4.29 扁平卡片追加「改其他」，v4.30 作品花絮卡片）。
 *
 * 仅在 6 个时间线分类页与作品详情页、且通过 localhost / 127.0.0.1 访问时按需加载：
 *  - 分类页卡片（.media-grid__cell[data-source-id]）右上角注入「删除」「改分类」按钮；
 *    路人照 / 日常照的扁平卡片额外注入「改其他」按钮（修改标题与日期，v4.29）；
 *  - 区域卡片（.date-group[data-entry-id]，仅活动/杂志/粉丝见面会/机场照）标题旁注入「修改」按钮；
 *  - 作品详情页花絮卡片（.behind-cell[data-behind-cell]）右上角注入「删除」「改分类」按钮（v4.30）；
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
    regionTitle: '修改区域',
    regionHint: '标题至少填写一种语言；日期支持 YYYY-MM-DD / YYYY-MM / YYYY 且真实存在。',
    editItem: '改其他',
    itemTitle: '修改标题与时间',
    itemHint: '标题至少填写一种语言；日期支持 YYYY-MM-DD / YYYY-MM / YYYY 且真实存在。',
    mergeTitle: '合并区域？',
    mergePrompt: '已存在同名同时间的区域，是否合并？',
    mergeHint: '确认后当前区域的 {n} 个来源将追加到已有区域，当前区域卡片会被移除；已有区域的标题与日期保持不变。',
    mergeConfirm: '确认合并',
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
    regionTitle: 'Edit region',
    regionHint: 'At least one language is required; date supports YYYY-MM-DD / YYYY-MM / YYYY and must exist.',
    editItem: 'Edit info',
    itemTitle: 'Edit title & date',
    itemHint: 'At least one language is required; date supports YYYY-MM-DD / YYYY-MM / YYYY and must exist.',
    mergeTitle: 'Merge region?',
    mergePrompt: 'A region with the same title and date already exists. Merge into it?',
    mergeHint: 'After confirming, the {n} sources of the current region will be appended to the existing region and the current region card will be removed; the existing title and date stay unchanged.',
    mergeConfirm: 'Merge',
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
    regionTitle: '영역 수정',
    regionHint: '제목은 한 가지 언어 이상 필요하며, 날짜는 YYYY-MM-DD / YYYY-MM / YYYY 형식의 실제 날짜여야 합니다.',
    editItem: '기타 수정',
    itemTitle: '제목 및 날짜 수정',
    itemHint: '제목은 한 가지 언어 이상 필요하며, 날짜는 YYYY-MM-DD / YYYY-MM / YYYY 형식의 실제 날짜여야 합니다.',
    mergeTitle: '영역 병합?',
    mergePrompt: '제목과 날짜가 같은 영역이 이미 있습니다. 병합할까요?',
    mergeHint: '확인하면 현재 영역의 출처 {n}개가 기존 영역에 추가되고 현재 영역 카드는 제거됩니다. 기존 영역의 제목과 날짜는 유지됩니다.',
    mergeConfirm: '병합',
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
      modal.setTitle(L.mergeTitle);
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

  // 分类页卡片（卡片外层单元格已带 data-source-id）
  root.querySelectorAll<HTMLElement>('.media-grid__cell[data-source-id]').forEach((cell) => {
    const sourceId = cell.dataset.sourceId;
    if (!sourceId || cell.querySelector(':scope > .admin-edit__actions')) return;
    cell.append(createCardActions(sourceId));
  });

  // 作品详情页花絮卡片（v4.30：包装单元格带 data-behind-cell，值为 `${slug}-b${index}`）
  if (category === 'works') {
    root.querySelectorAll<HTMLElement>('.behind-cell[data-behind-cell]').forEach((cell) => {
      const sourceId = cell.dataset.behindCell;
      if (!sourceId || cell.querySelector(':scope > .admin-edit__actions')) return;
      cell.append(createCardActions(sourceId));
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
}
