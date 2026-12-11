/**
 * 花絮来源网格的批次加载（规范 §6.2.5.6）。
 *
 * - 卡片数量 = 来源数量，SSR 全量渲染（无 JS 时全部可见，渐进增强底线）；
 * - JS 接管后每批 24 张，`> 24` 才显示「加载更多 · 剩 N」，`≤ 24` 不渲染任何控件；
 * - 点击卡片 → 通用媒体弹窗，媒体范围仅该来源的 media[]（不跨来源 / 不跨作品）；
 * - 点击「加载更多」后焦点保持在控件上；控件消失时交给首个新出现的卡片，避免焦点掉回 body。
 */
import type { ModalApi } from './modal';
import type { ClientItem } from './types';

export interface BehindGridOptions {
  /** 通用弹窗 API */
  api: ModalApi;
  /** 与卡片 `data-behind-id` 对应的来源条目（由详情页注入的 JSON 提供） */
  items: ClientItem[];
  /** 每批卡片数（规范：24） */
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
  const items = new Map(options.items.map((item) => [item.sourceId, item]));
  const batch = Math.max(1, options.batch);
  let shown = Math.min(batch, cards.length);

  /** 按 shown 标记隐藏；hidden 属性比改样式更利于读屏与 Tab 顺序 */
  const syncCards = (): void => {
    cards.forEach((card, index) => {
      card.hidden = index >= shown;
    });
  };

  /** 同步「加载更多 · 剩 N」：剩余量按**剩余来源数**计（不是剩余卡片批次） */
  const syncMore = (): void => {
    if (!more) return;
    const remaining = Math.max(0, cards.length - shown);
    more.hidden = remaining <= 0;
    if (more.hidden) return;
    const template = more.dataset.moreTemplate ?? '';
    if (template) more.textContent = template.replace('{n}', String(remaining));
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

  more?.addEventListener('click', () => {
    const previousShown = shown;
    shown = Math.min(cards.length, shown + batch);
    syncCards();
    syncMore();
    // 已全部加载时按钮消失，焦点交给首个新出现的卡片
    keepFocus(shown >= cards.length ? cards[previousShown] ?? cards[cards.length - 1] : more);
  });

  // 卡片点击 → 该来源的通用媒体弹窗
  cards.forEach((card) => {
    card.addEventListener('click', () => {
      const item = items.get(card.dataset.behindId ?? '');
      if (item) options.api.open(item, card);
    });
  });

  // 初始批次：仅当超过一批时才隐藏多余卡片（≤24 保持 SSR 全量可见，不出现任何控件）
  if (cards.length > batch) {
    syncCards();
    syncMore();
  } else if (more) {
    more.hidden = true;
  }
}
