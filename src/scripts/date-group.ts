/**
 * 日期分组卡片内部内容分页（纯按钮驱动，批次按屏）：
 *  - 首行由 CSS nth-child 保证；JS 加 js-paged 后改由 .is-pending 控制；
 *  - 卡片内部下方「加载更多 · 剩 N」按钮一次补足约一屏（≥2 行、≤36 张），不做组内滚动续载；
 *  - 全部加载后显示「已加载全部 + 收起」，收起回到首行；
 *  - 单行分组不显示任何控件；筛选生效时由 CSS 展示全部并隐藏控件。
 *
 * 为什么不做组内滚动续载（规范 §6.3.4）：组内续载与页面级分组续载由同一次滚动触发，
 * 两级 IntersectionObserver / scroll 会互相抢手势，用户无法预期下一秒加载的是本组还是下一组。
 *
 * 注意：滚动哨兵只负责页面级「哪些分组进入视窗」（lazy-groups.ts），
 * 本文件不注册任何 scroll 监听；排序切换会重排 DOM，每次操作都重新读取卡片列表。
 */

/** 单次「加载更多」最多解锁的卡片数（防一次性铺出过多 DOM） */
const BATCH_MAX = 36;
/** 量不到首张卡片高度时的兜底单卡高度（px） */
const CARD_HEIGHT_FALLBACK = 240;
/** 网格行间距，与 .media-grid 的 gap 保持一致 */
const CARD_GAP = 16;

/** 组 → 状态重算函数；排序 / 筛选广播时按新的可见卡片集合重设每组可见范围 */
const resyncers = new Map<HTMLElement, { resync: () => void; reset: () => void }>();
/** 广播监听只绑一次（模块级标记，重复 initDateGroups() 不会叠加监听） */
let resortedBound = false;

/** 读取 sticky header 高度（CSS 变量），用于估算「视窗可用高度」 */
function headerHeight(): number {
  const raw = window
    .getComputedStyle(document.documentElement)
    .getPropertyValue('--header-height')
    .trim();
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) && value > 0 ? value : 64;
}

/**
 * 计算一次点击应解锁的卡片数（规范 §6.3.4 公式）：
 * `batch = max(cols × 2, ceil(视窗可用高度 / 单卡高度) × cols)`，再取 `min(batch, 36)`。
 * 视窗可用高度 = innerHeight − headerHeight（筛选栏是 sticky 覆盖层，不占文档流高度，近似为 0）。
 */
function batchSize(cols: number, cells: HTMLElement[]): number {
  const available = Math.max(320, window.innerHeight - headerHeight());
  const measured = cells[0]?.getBoundingClientRect().height ?? 0;
  // 分组处于 is-lazy 隐藏态时量到 0，用兜底值避免 batch 退化成 0
  const cardHeight = (measured > 24 ? measured : CARD_HEIGHT_FALLBACK) + CARD_GAP;
  const rowsForScreen = Math.ceil(available / cardHeight);
  return Math.min(Math.max(cols * 2, rowsForScreen * cols), BATCH_MAX);
}

export function initDateGroups(): void {
  // 排序广播：重排后卡片顺序变了，is-pending 停留原位会导致空位 / 漏卡，必须整组重算
  if (!resortedBound) {
    resortedBound = true;
    document.addEventListener('gallery:groups-resorted', () => {
      resyncers.forEach(({ resync }, group) => {
        // 分组可能因筛选 / 路由切换被移除，顺手清理失效引用
        if (!group.isConnected) resyncers.delete(group);
        else resync();
      });
    });
    document.addEventListener('gallery:filter-changed', () => {
      resyncers.forEach(({ reset }, group) => {
        if (!group.isConnected) resyncers.delete(group);
        else reset();
      });
    });
  }

  const groups = Array.from(document.querySelectorAll<HTMLElement>('[data-group]'));

  groups.forEach((group) => {
    // 幂等：同一分组重复初始化时直接跳过，避免按钮挂多个 click 处理器
    if (group.dataset.datesBound === '1') return;

    const grid = group.querySelector<HTMLElement>('[data-group-grid]');
    const more = group.querySelector<HTMLButtonElement>('[data-group-more]');
    const end = group.querySelector<HTMLElement>('[data-group-end]');
    const toggle = group.querySelector<HTMLButtonElement>('[data-group-toggle]');
    if (!grid || !grid.querySelector('[data-group-cell]')) return;
    group.dataset.datesBound = '1';

    // JS 接管：取消 CSS nth-child 的首行硬限制，改由 .is-pending 控制
    grid.classList.add('js-paged');

    /** 读取当前断点列数（CSS 定义在 .card-grid 的 --cols） */
    const currentCols = (): number => {
      const raw = window.getComputedStyle(grid).getPropertyValue('--cols').trim();
      const value = Number.parseInt(raw, 10);
      return Number.isFinite(value) && value > 0 ? value : 2;
    };

    /** 全部卡片：切换排序会重排 DOM，每次重新读取 */
    const getAllCells = (): HTMLElement[] =>
      Array.from(grid.querySelectorAll<HTMLElement>('[data-group-cell]'));

    /** 参与分页的卡片：仅当前未被年份等筛选隐藏的卡片 */
    const getCells = (): HTMLElement[] => getAllCells().filter((cell) => !cell.hidden);

    /** 卡片内容是否超过一行（决定是否需要加载 / 收起控件） */
    const hasMultiRow = (): boolean => getCells().length > currentCols();

    let cols = currentCols();
    let shown = Math.min(cols, getCells().length);
    let fullyExpanded = false;

    /** 按 shown 标记 pending（按当前 DOM 顺序，排序后仍是「排序结果的前 N 张」可见） */
    const syncCells = (): void => {
      const cells = getCells();
      cells.forEach((cell, index) => cell.classList.toggle('is-pending', index >= shown));
      // 被筛选隐藏的卡片不保留 pending 状态，重新露出时由 reset 重算
      getAllCells().forEach((cell) => {
        if (cell.hidden) cell.classList.remove('is-pending');
      });
    };

    /** 同步卡片内部下方控件：未完 → 加载更多（带剩余量）；已完且多行 → 已加载全部 + 收起 */
    const syncControls = (): void => {
      const total = getCells().length;
      const complete = shown >= total;
      const multi = total > currentCols();
      if (more) {
        more.hidden = complete || !multi;
        if (!more.hidden) {
          // 剩余量写进按钮文案：模板来自 Astro 的 data-more-template（脚本内不硬编码中文）
          const template = more.dataset.moreTemplate ?? '';
          const remaining = Math.max(0, total - shown);
          if (template) more.textContent = template.replace('{n}', String(remaining));
        }
      }
      if (end) end.hidden = !complete || !multi;
      if (toggle) {
        toggle.hidden = !complete || !multi;
        toggle.textContent = toggle.dataset.collapse ?? '';
      }
    };

    /** 全部展开完成 */
    const markComplete = (): void => {
      fullyExpanded = true;
      syncCells();
      syncControls();
    };

    /** 让人工触发的焦点跟随按钮：按钮被内容下推后，必要时把它拉回视口边缘 */
    const keepFocus = (target: HTMLButtonElement | null): void => {
      if (!target || target.hidden) return;
      // preventScroll：先只移动焦点，避免 focus 自带滚动把页面顶到分组头部
      target.focus({ preventScroll: true });
      const rect = target.getBoundingClientRect();
      if (rect.top < 0 || rect.bottom > window.innerHeight) {
        target.scrollIntoView({ block: 'nearest' });
      }
    };

    /** 点「加载更多」：按「批次按屏」补齐，焦点保持在按钮（按钮消失时交给「收起」） */
    const revealBatch = (): void => {
      const cells = getCells();
      if (shown >= cells.length) {
        markComplete();
        return;
      }
      shown = Math.min(cells.length, shown + batchSize(cols, cells));
      if (shown >= cells.length) markComplete();
      else {
        syncCells();
        syncControls();
      }
      // 全部加载后「加载更多」被隐藏，焦点必须交给仍在的「收起」，否则会掉回 body
      keepFocus(shown >= cells.length ? toggle : more);
    };

    /** 收起：回到首行 */
    const collapse = (): void => {
      fullyExpanded = false;
      cols = currentCols();
      shown = Math.min(cols, getCells().length);
      syncCells();
      syncControls();
      keepFocus(toggle);
    };

    /**
     * 排序后重算：重排只换了卡片顺序，未重算的话 is-pending 会停在原下标上，
     * 出现「首行有空位 / 部分卡片永远不显示」。
     * 收起态回到 1 行；展开态保持「全部可见」。
     */
    const resync = (): void => {
      cols = currentCols();
      const total = getCells().length;
      if (fullyExpanded || total <= cols) {
        fullyExpanded = true;
        shown = total;
      } else {
        shown = Math.min(cols, total);
      }
      syncCells();
      syncControls();
    };

    /** 筛选条件变化：按新的可见卡片集合回到首行折叠态（多行时显示「加载更多」） */
    const reset = (): void => {
      cols = currentCols();
      const total = getCells().length;
      fullyExpanded = total <= cols;
      shown = Math.min(cols, total);
      syncCells();
      syncControls();
    };

    more?.addEventListener('click', revealBatch);
    toggle?.addEventListener('click', collapse);

    /** 初始：单行不显示任何控件；多行只显示首行 + 加载更多 */
    reset();

    resyncers.set(group, { resync, reset });

    /** 窗口尺寸变化导致列数改变时，按已解锁行数重算；跨过单行阈值时同步控件 */
    window.addEventListener(
      'resize',
      () => {
        const next = currentCols();
        if (next === cols) return;
        const revealedRows = Math.ceil(shown / cols);
        cols = next;
        const total = getCells().length;
        if (!hasMultiRow()) {
          shown = total;
          fullyExpanded = true;
          syncCells();
          syncControls();
          return;
        }
        shown = fullyExpanded ? total : Math.min(total, revealedRows * cols);
        syncCells();
        syncControls();
      },
      { passive: true },
    );
  });
}
