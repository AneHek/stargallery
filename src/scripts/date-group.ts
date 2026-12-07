/**
 * 日期分组卡片内部内容分页（纯按钮驱动）：
 *  - 首行由 CSS nth-child 保证；JS 加 js-paged 后改由 .is-pending 控制；
 *  - 卡片内部下方「加载更多」按钮按当前断点列数（--cols）逐行解锁；
 *  - 全部加载后显示「已加载全部 + 收起」，收起回到首行；
 *  - 单行分组不显示任何控件；筛选生效时由 CSS 展示全部并隐藏控件。
 *
 * 注意：滚动哨兵只负责页面级「哪些分组 / 分片进入视窗」（lazy-groups.ts），
 * 不参与卡片内部内容的展开；排序切换会重排 DOM，卡片列表每次重新读取。
 */
export function initDateGroups(): void {
  const groups = Array.from(document.querySelectorAll<HTMLElement>('[data-group]'));

  groups.forEach((group) => {
    const grid = group.querySelector<HTMLElement>('[data-group-grid]');
    const more = group.querySelector<HTMLButtonElement>('[data-group-more]');
    const end = group.querySelector<HTMLElement>('[data-group-end]');
    const toggle = group.querySelector<HTMLButtonElement>('[data-group-toggle]');
    if (!grid || !grid.querySelector('[data-group-cell]')) return;

    // JS 接管：取消 CSS nth-child 的首行硬限制，改由 .is-pending 控制
    grid.classList.add('js-paged');

    /** 读取当前断点列数（CSS 定义在 .card-grid 的 --cols） */
    const currentCols = (): number => {
      const raw = window.getComputedStyle(grid).getPropertyValue('--cols').trim();
      const value = Number.parseInt(raw, 10);
      return Number.isFinite(value) && value > 0 ? value : 2;
    };

    /** 每次重新读取卡片：切换排序会重排 DOM，缓存初始数组会导致首行标记错位 */
    const getCells = (): HTMLElement[] =>
      Array.from(grid.querySelectorAll<HTMLElement>('[data-group-cell]'));

    /** 卡片内容是否超过一行（决定是否需要加载 / 收起控件） */
    const hasMultiRow = (): boolean => getCells().length > currentCols();

    let cols = currentCols();
    let shown = Math.min(cols, getCells().length);
    let fullyExpanded = false;

    /** 按 shown 标记 pending（按当前 DOM 顺序，排序后仍是第一行可见） */
    const syncCells = (): void => {
      getCells().forEach((cell, index) => cell.classList.toggle('is-pending', index >= shown));
    };

    /** 同步卡片内部下方控件：未完 → 加载更多；已完且多行 → 已加载全部 + 收起 */
    const syncControls = (): void => {
      const complete = shown >= getCells().length;
      const multi = hasMultiRow();
      if (more) more.hidden = complete || !multi;
      if (end) end.hidden = !complete || !multi;
      if (toggle) {
        toggle.hidden = !complete || !multi;
        toggle.textContent = toggle.dataset.collapse ?? '';
        toggle.setAttribute('aria-expanded', String(complete && multi));
      }
    };

    /** 全部展开完成 */
    const markComplete = (): void => {
      fullyExpanded = true;
      syncCells();
      syncControls();
    };

    /** 点「加载更多」：按当前列数解锁恰好一行 */
    const revealNext = (): void => {
      if (shown >= getCells().length) {
        markComplete();
        return;
      }
      shown = Math.min(getCells().length, shown + cols);
      if (shown >= getCells().length) markComplete();
      else {
        syncCells();
        syncControls();
      }
    };

    /** 收起：回到首行 */
    const collapse = (): void => {
      fullyExpanded = false;
      cols = currentCols();
      shown = Math.min(cols, getCells().length);
      syncCells();
      syncControls();
    };

    more?.addEventListener('click', revealNext);
    toggle?.addEventListener('click', collapse);

    /** 初始：单行不显示任何控件；多行只显示首行 + 加载更多 */
    if (hasMultiRow()) {
      shown = Math.min(cols, getCells().length);
      syncCells();
      syncControls();
    } else {
      shown = getCells().length;
      fullyExpanded = true;
      syncCells();
      syncControls();
    }

    /** 窗口尺寸变化导致列数改变时，按已解锁行数重算；跨过单行阈值时同步控件 */
    window.addEventListener(
      'resize',
      () => {
        const next = currentCols();
        if (next === cols) return;
        const revealedRows = Math.ceil(shown / cols);
        cols = next;
        if (!hasMultiRow()) {
          shown = getCells().length;
          fullyExpanded = true;
          syncCells();
          syncControls();
          return;
        }
        shown = fullyExpanded ? getCells().length : Math.min(getCells().length, revealedRows * cols);
        syncCells();
        syncControls();
      },
      { passive: true },
    );
  });
}
