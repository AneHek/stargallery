/**
 * 花絮 / 宣传活动来源网格的批次加载（规范 §6.2.5.6）。
 *
 * - 卡片数量 = 来源数量，SSR 全量渲染（无 JS 时仍有首屏 4 张可读内容）；
 * - 首屏 4 张由 SSR 直出真实 `src`，第 5 张起带 `is-pending` + `data-src` 待解锁；
 * - 网格底部哨兵进入视窗（提前 200px）→ 解锁下一批，每批 8 张；
 * - 解锁时同步把 `data-src` 换成真实 `src`（全局懒加载只在初始化时扫一遍节点，
 *   新解锁的图不会再被它捡到，所以必须在这里自己切换）；
 * - 仅当来源总数 > 阈值（详情页传入的 `batch`，即 24）时 SSR 才输出「加载更多」按钮，
 *   每点一次同样解锁 8 张，文案由 `data-more-template` 下发、脚本只替换 `{n}`；
 * - 不支持 IntersectionObserver / 找不到哨兵时一次性全部解锁；
 * - 点击卡片 → 通用媒体弹窗，媒体范围仅该来源的 media[]（不跨来源 / 不跨作品）。
 */
import type { ModalApi } from './modal';
import type { ClientItem } from './types';

/** 首屏直出的卡片数（与 BehindSourceGrid.astro 的 INITIAL_VISIBLE 一致） */
const INITIAL_VISIBLE = 4;
/** 每批解锁的卡片数 */
const SCROLL_STEP = 8;
/** 「加载更多」出现的来源数阈值（详情页传 batch: 24，保持签名兼容） */
const MORE_THRESHOLD = 24;
/** 哨兵提前量：距视口 200px 即开始解锁 */
const SENTINEL_MARGIN = 200;

export interface BehindGridOptions {
  /** 通用弹窗 API */
  api: ModalApi;
  /** 与卡片 `data-behind-id` 对应的来源条目（由详情页注入的 JSON 提供） */
  items: ClientItem[];
  /** 来源数超过该值才出现「加载更多」按钮（规范：24） */
  batch: number;
}

/** 初始化花絮来源网格 */
export function initBehindGrid(options: BehindGridOptions): void {
  const grid = document.querySelector<HTMLElement>('[data-behind-grid]');
  if (!grid) return;
  if (grid.dataset.behindBound === '1') return;
  grid.dataset.behindBound = '1';

  const cards = Array.from(grid.querySelectorAll<HTMLElement>('[data-behind-id]'));
  if (!cards.length) return;

  const more = document.querySelector<HTMLButtonElement>('[data-behind-more]');
  const sentinel = document.querySelector<HTMLElement>('[data-behind-sentinel]');
  const items = new Map(options.items.map((item) => [item.sourceId, item]));
  const total = cards.length;
  const threshold = Math.max(1, options.batch || MORE_THRESHOLD);
  let shown = Math.min(INITIAL_VISIBLE, total);

  /**
   * 单卡解锁：把 `data-src` 换成真实 `src`，并沿用全局懒加载的约定
   * （load → `.loaded` 并移除 `data-src`；error → `.error` 并换三语占位图）。
   */
  const revealCard = (card: HTMLElement): void => {
    card.classList.remove('is-pending');
    card.hidden = false;
    const img = card.querySelector<HTMLImageElement>('img[data-src]');
    const src = img?.dataset.src;
    if (!img || !src) return;
    img.addEventListener(
      'load',
      () => {
        img.classList.add('loaded');
        img.removeAttribute('data-src');
      },
      { once: true },
    );
    img.addEventListener(
      'error',
      () => {
        img.classList.add('error');
        img.removeAttribute('data-src');
        const fallback = img.dataset.fallback;
        if (fallback && img.src !== fallback) {
          img.dataset.fallbackApplied = '1';
          img.src = fallback;
        }
      },
      { once: true },
    );
    img.src = src;
  };

  /** 解锁到 `count` 张，返回是否真的解锁了新卡片 */
  const showThrough = (count: number): boolean => {
    const target = Math.min(total, Math.max(shown, count));
    if (target <= shown) return false;
    for (let index = shown; index < target; index += 1) revealCard(cards[index]);
    shown = target;
    return true;
  };

  /** 同步「加载更多 · 剩 N」：剩余量按**剩余来源数**计 */
  const syncMore = (): void => {
    if (!more) return;
    const remaining = Math.max(0, total - shown);
    more.hidden = remaining <= 0;
    if (more.hidden) return;
    const template = more.dataset.moreTemplate ?? '';
    if (template) more.textContent = template.replace('{n}', String(remaining));
  };

  /** 全部解锁后收起哨兵，不留任何可见残留 */
  const hideSentinel = (): void => {
    if (sentinel) sentinel.hidden = true;
  };

  /**
   * 焦点跟随：按钮可能被新卡片下推或直接隐藏，
   * 用 preventScroll 只移动焦点，必要时再把控件拉回视口边缘。
   */
  const keepFocus = (target: HTMLElement | null): void => {
    if (!target || target.hidden) return;
    target.focus({ preventScroll: true });
    const rect = target.getBoundingClientRect();
    if (rect.top < 0 || rect.bottom > window.innerHeight) {
      target.scrollIntoView({ block: 'nearest' });
    }
  };

  const unlockBatch = (): void => {
    showThrough(shown + SCROLL_STEP);
    syncMore();
    if (shown >= total) hideSentinel();
  };

  /** 一屏可能装下多批：解锁后哨兵仍在预加载区就继续，直到填满或解锁完 */
  const fillViewport = (): void => {
    let guard = 0;
    while (
      shown < total &&
      sentinel &&
      !sentinel.hidden &&
      sentinel.getBoundingClientRect().top <= window.innerHeight + SENTINEL_MARGIN &&
      guard < total
    ) {
      guard += 1;
      unlockBatch();
    }
    if (shown >= total) hideSentinel();
  };

  more?.addEventListener('click', () => {
    const previousShown = shown;
    showThrough(shown + SCROLL_STEP);
    syncMore();
    if (shown >= total) hideSentinel();
    // 已全部加载时按钮消失，焦点交给首个新出现的卡片
    keepFocus(shown >= total ? cards[previousShown] ?? cards[total - 1] : more);
    // 点完一批后若哨兵仍在预加载区，继续补满一屏
    fillViewport();
  });

  // 卡片点击 → 该来源的通用媒体弹窗
  cards.forEach((card) => {
    card.addEventListener('click', () => {
      const item = items.get(card.dataset.behindId ?? '');
      if (item) options.api.open(item, card);
    });
  });

  // 来源数不超过阈值时 SSR 不输出按钮，这里只做保险：存在就保持隐藏
  if (more && total <= threshold) more.hidden = true;

  if (shown >= total) {
    // 首屏已覆盖全部来源：无需哨兵与观察器
    hideSentinel();
    syncMore();
    return;
  }

  if (!('IntersectionObserver' in window) || !sentinel) {
    // 渐进增强兜底：一次性全部解锁
    showThrough(total);
    syncMore();
    hideSentinel();
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        unlockBatch();
        if (shown >= total) {
          observer.disconnect();
          return;
        }
        fillViewport();
      });
    },
    { rootMargin: `${SENTINEL_MARGIN}px`, threshold: 0 },
  );

  observer.observe(sentinel);
  syncMore();
}
