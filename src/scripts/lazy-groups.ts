/** 每次滚动解锁的日期分组数量 */
const GROUP_BATCH = 2;
/** 哨兵预取距离（与 IO 的 rootMargin 一致） */
const PREFETCH = 200;
/** 接力解锁的循环上限（防御：哨兵坐标异常时不至于无限解锁全部内容） */
const MAX_CHAIN_LOOPS = 50;

/**
 * 分类页滚动懒加载：
 *  - grouped（四类活动）：底部哨兵 IntersectionObserver 解锁后续日期分组（DOM show/hide）
 *  - flat（路人/日常）：首屏只解锁到 100vh，滚动到接近底部时逐行解锁已渲染卡片（数据已在 SSR DOM 内，不再 fetch）
 * 筛选 / 搜索生效时由 CSS 展示全部，哨兵隐藏。
 * 排序切换会重排卡片与分组，可见部分需按新顺序重设（gallery:groups-resorted）。
 */

/** 通用哨兵观察器：不支持 IO 时回退为「全部解锁」 */
function observeSentinel(
  sentinel: HTMLElement | null,
  onEnter: () => void,
  onFallback: () => void,
): IntersectionObserver | undefined {
  if (!sentinel) {
    onFallback();
    return undefined;
  }
  if (!('IntersectionObserver' in window)) {
    onFallback();
    return undefined;
  }
  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) onEnter();
    },
    { rootMargin: `${PREFETCH}px`, threshold: 0 },
  );
  observer.observe(sentinel);
  return observer;
}

/** grouped 布局：哨兵滚动进入视窗时解锁后续分组 */
function initGrouped(sentinel: HTMLElement | null, end: HTMLElement | null): void {
  const container = document.querySelector<HTMLElement>('[data-groups]');
  if (!container) return;
  /** 全部日期分组：data-lazy-group 只标在 SSR 阶段被判定为懒加载的组上，
      用它做集合会导致「首批」永远多于 GROUP_BATCH，故按 data-group 取全集 */
  const allGroups = (): HTMLElement[] =>
    Array.from(container.querySelectorAll<HTMLElement>('[data-group]'));
  if (!allGroups().length) return;

  let observer: IntersectionObserver | undefined;
  let rafId = 0;
  let loops = 0;
  /** 待解锁分组：仅统计未被筛选隐藏（group.hidden）的分组，每次按当前 DOM 顺序读取 */
  const pending = (): HTMLElement[] =>
    allGroups().filter((group) => !group.hidden && group.classList.contains('is-lazy'));

  const finish = (): void => {
    observer?.disconnect();
    observer = undefined;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (sentinel) sentinel.hidden = true;
    if (end) end.hidden = false;
  };

  const revealNext = (): void => {
    pending()
      .slice(0, GROUP_BATCH)
      .forEach((group) => group.classList.remove('is-lazy'));
    if (!pending().length) finish();
  };

  /** 哨兵是否仍在预取范围内（与 IO 的 rootMargin + 视口底边等价的判定） */
  const sentinelInPrefetch = (): boolean => {
    if (!sentinel) return false;
    return sentinel.getBoundingClientRect().top <= window.innerHeight + PREFETCH;
  };

  const unlockAll = (): void => {
    allGroups()
      .filter((group) => !group.hidden)
      .forEach((group) => group.classList.remove('is-lazy'));
    finish();
  };

  /** 页面是否存在可滚动空间（哨兵之外还剩多少可滚距离） */
  const hasScrollSpace = (): boolean =>
    document.documentElement.scrollHeight > window.innerHeight + PREFETCH;

  /**
   * 死锁兜底：解锁 2 组后若页面仍不满一屏，哨兵持续可见但 IO 不会因「仍然可见」再次回调，
   * 后续分组永远不出现。这里用 rAF 接力继续解锁，直到哨兵离开预取范围或没有待解锁分组。
   * 走到循环上限仍没撑出滚动空间时（内容确实不足一屏），一次性全部解锁收尾。
   */
  const chainReveal = (): void => {
    if (rafId) return;
    loops = 0;
    const step = (): void => {
      rafId = 0;
      if (!pending().length) {
        finish();
        return;
      }
      if (!sentinelInPrefetch()) return;
      loops += 1;
      if (loops > MAX_CHAIN_LOOPS) {
        // 防御：接力 50 轮仍停在预取范围内 → 页面根本没有滚动空间，直接全解锁
        if (!hasScrollSpace()) unlockAll();
        return;
      }
      revealNext();
      if (!pending().length) return;
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
  };

  /** IO 回调：解锁下一批后立刻接力补检（IO 不会因「仍然可见」再次触发） */
  const onSentinelEnter = (): void => {
    revealNext();
    chainReveal();
  };

  /**
   * 按当前 DOM 顺序重设首批可见分组并重启哨兵。
   * 排序切换后旧日期可能排到前面，必须重新决定哪些分组处于懒加载状态。
   */
  const resetToFirstBatch = (): void => {
    const groups = allGroups();
    const candidates = groups.filter((group) => !group.hidden);
    // 被筛选隐藏的分组不保留 is-lazy；候选分组中只有前 2 组先展示，其余滚动解锁
    groups.forEach((group) => {
      if (group.hidden) group.classList.remove('is-lazy');
    });
    candidates.forEach((group, index) =>
      group.classList.toggle('is-lazy', index >= GROUP_BATCH),
    );
    observer?.disconnect();
    observer = undefined;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (!pending().length) {
      finish();
      return;
    }
    if (sentinel) sentinel.hidden = false;
    if (end) end.hidden = true;
    observer = observeSentinel(sentinel, onSentinelEnter, unlockAll);
    // 首批解锁后立即补检：内容不满一屏时 IO 不会再回调，必须主动接力
    chainReveal();
  };

  resetToFirstBatch();
  document.addEventListener('gallery:groups-resorted', resetToFirstBatch);
  // 年份筛选变化后重新按候选分组分配「前 2 组 + 滚动解锁」
  document.addEventListener('gallery:filter-changed', resetToFirstBatch);
}

/**
 * flat 布局（路人照 / 日常照）：卡片在 SSR 时已全部内嵌进 DOM（超出首屏的带 is-pending），
 * 这里只做「按视口高度逐行解锁」：
 *  - 首屏只保留到 100vh 的整行，其余收起
 *  - 滚动到接近底部时逐行解锁，直到全部展开后显示「已加载全部」
 * 不再 fetch 静态分片：分片内容是 items.slice(12) 的副本，追加会造成重复卡片。
 */
function initFlat(sentinel: HTMLElement | null, end: HTMLElement | null): void {
  const grid = document.querySelector<HTMLElement>('[data-flat-grid]');
  if (!grid) return;
  const container = grid.querySelector<HTMLElement>('[data-group-grid]');
  if (!container) return;

  /** 当前断点列数（CSS 定义在 .detail-grid 的 --cols） */
  const currentCols = (): number => {
    const raw = window.getComputedStyle(container).getPropertyValue('--cols').trim();
    const value = Number.parseInt(raw, 10);
    return Number.isFinite(value) && value > 0 ? value : 2;
  };

  /** 全部卡片 */
  const allCells = (): HTMLElement[] =>
    Array.from(container.querySelectorAll<HTMLElement>('[data-group-cell]'));

  /** 当前未被年份等筛选隐藏的卡片 */
  const activeCells = (): HTMLElement[] => allCells().filter((cell) => !cell.hidden);

  /** 尚未解锁的可见卡片：按当前 DOM 顺序读取，排序 / 筛选切换后自动跟随新集合 */
  const pendingCells = (): HTMLElement[] =>
    activeCells().filter((cell) => cell.classList.contains('is-pending'));

  /** 解锁一行（按当前列数） */
  const revealRow = (): boolean => {
    const pending = pendingCells();
    if (!pending.length) return false;
    pending.slice(0, currentCols()).forEach((cell) => cell.classList.remove('is-pending'));
    return true;
  };

  /**
   * 逐行解锁直到网格底部达到目标高度。
   * @param target 目标底边（相对视口）：首屏 100vh；滚动触发时留一屏缓冲，避免贴着底边一行一行地蹦
   */
  const fillTo = (target: number): void => {
    let guard = 0;
    while (container.getBoundingClientRect().bottom < target && revealRow()) {
      guard += 1;
      if (guard > 300) break; // 防御：列数异常时不至于死循环
    }
  };

  /** 全部展开后隐藏哨兵、显示「已加载全部」 */
  const settle = (): void => {
    if (pendingCells().length) return;
    if (sentinel) sentinel.hidden = true;
    if (end) end.hidden = false;
  };

  /**
   * 首屏裁剪：按视口高度只保留到 100vh 的整行，其余转 is-pending 等待滚动解锁，
   * 避免小窗口一次铺出远超一屏的内容。
   */
  const trimInitial = (): void => {
    const all = allCells();
    if (!all.length) return;
    // 先清空 pending，按当前筛选后的可见卡片重新量首屏（隐藏卡片不占行）
    all.forEach((cell) => cell.classList.remove('is-pending'));
    const cells = activeCells();
    if (!cells.length) return;
    const cols = currentCols();
    const viewportBottom = window.innerHeight;
    let cut = cells.length;
    for (let i = 0; i < cells.length; i += 1) {
      const isRowEnd = (i + 1) % cols === 0 || i === cells.length - 1;
      // 该行底部已越过视口底部、且后面还有卡片 → 从下一行开始收起
      if (isRowEnd && cells[i].getBoundingClientRect().bottom >= viewportBottom && i + 1 < cells.length) {
        cut = i + 1;
        break;
      }
    }
    cells.forEach((cell, index) => cell.classList.toggle('is-pending', index >= cut));
  };

  /** 哨兵是否接近视口底部（200px 预取，与 grouped 的 rootMargin 一致） */
  const sentinelNear = (): boolean => {
    if (!sentinel) return true;
    return sentinel.getBoundingClientRect().top <= window.innerHeight + PREFETCH;
  };

  /** 按当前可见卡片重置首屏裁剪与哨兵（初始化 / 年份筛选变化时调用） */
  const resetLayout = (): void => {
    trimInitial();
    if (!activeCells().length) {
      if (sentinel) sentinel.hidden = true;
      if (end) end.hidden = true;
      return;
    }
    if (sentinel) sentinel.hidden = false;
    if (end) end.hidden = true;
    fillTo(window.innerHeight);
    settle();
  };

  resetLayout();

  /**
   * 滚动事件 + rAF 节流驱动（不用 IntersectionObserver）：
   * 解锁会改变布局，IO 在一次回调内不会因为「仍然可见」再次触发，
   * 容易出现滚动到底却只多出一行的问题；滚动驱动天然幂等，不存在自激循环（规范 §6.3.6）。
   */
  let ticking = false;
  const onScroll = (): void => {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(() => {
      ticking = false;
      if (!sentinelNear()) return;
      // 滚动触发时多补一屏，避免每次只冒出一行
      fillTo(window.innerHeight * 2);
      settle();
    });
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  // 年份筛选变化后按新的可见卡片集合重新裁剪首屏，保持逐行懒加载而非全部展开
  document.addEventListener('gallery:filter-changed', resetLayout);
}

export function initLazyGroups(): void {
  const root = document.querySelector<HTMLElement>('[data-layout]');
  const layout = root?.dataset.layout;
  const sentinel = document.querySelector<HTMLElement>('[data-page-sentinel]');
  const end = document.querySelector<HTMLElement>('[data-page-end]');
  if (layout === 'grouped') initGrouped(sentinel, end);
  else if (layout === 'flat') initFlat(sentinel, end);
}
