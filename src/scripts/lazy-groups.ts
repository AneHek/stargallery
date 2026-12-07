import { assetPath } from '../lib/paths';
import type { ClientItem } from './types';

/** 每次滚动解锁的日期分组数量 */
const GROUP_BATCH = 2;

/**
 * 分类页分组级滚动懒加载（由底部哨兵进入视窗驱动，无按钮）：
 *  - grouped（四类活动）：解锁后续分组（DOM show/hide）
 *  - flat（路人/日常）：fetch 静态 JSON 分片追加卡片 + 骨架屏
 * 筛选 / 搜索生效时由 CSS 展示全部，哨兵隐藏。
 * 排序切换会重排分组，首批可见分组需按新顺序重设（gallery:groups-resorted）。
 */

/** 生成骨架卡，避免分片加载期间高度跳动 */
function createSkeleton(count: number): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'skeleton-grid';
  wrap.dataset.skeleton = '';
  for (let i = 0; i < count; i += 1) {
    const card = document.createElement('div');
    card.className = 'skeleton-card';
    wrap.append(card);
  }
  return wrap;
}

/** 由已本地化的 ClientItem 创建卡片 DOM（结构与 Card.astro detail 布局一致） */
function buildCard(item: ClientItem): HTMLElement {
  const cell = document.createElement('div');
  cell.className = 'media-grid__cell card-grid__cell';
  cell.dataset.groupCell = '';
  cell.dataset.sourceId = item.sourceId;
  // 排序重排的是卡片外层容器，分片追加的卡片也必须带排序键
  cell.dataset.sortKey = item.sortKey;

  const button = document.createElement('button');
  button.className = 'media-card media-card--detail';
  button.type = 'button';
  button.dataset.sourceId = item.sourceId;
  button.dataset.tags = item.tags.join(',');
  button.dataset.search = [item.title, item.description ?? '', ...item.tags]
    .join(' ')
    .toLocaleLowerCase();
  button.dataset.sortKey = item.sortKey;
  button.setAttribute('aria-label', item.title);

  const media = document.createElement('span');
  media.className = 'media-card__media';
  const img = document.createElement('img');
  img.className = 'media-card__img';
  img.src = assetPath('/images/thumbs/placeholder.svg');
  img.dataset.src = item.thumbnail || assetPath('/images/placeholder-failed.webp');
  img.dataset.fallback = assetPath('/images/placeholder-failed.webp');
  img.alt = item.title;
  img.loading = 'lazy';
  img.referrerPolicy = 'no-referrer';
  media.append(img);
  const first = item.media[0];
  if (first?.kind === 'video') {
    const type = document.createElement('span');
    type.className = 'media-card__type';
    type.textContent = '视频';
    media.append(type);
    if (first.duration) {
      const badge = document.createElement('span');
      badge.className = 'media-card__badge';
      badge.textContent = first.duration;
      media.append(badge);
    }
  } else if (item.media.length > 1) {
    const badge = document.createElement('span');
    badge.className = 'media-card__badge';
    badge.textContent = `+${item.media.length}`;
    media.append(badge);
  }
  button.append(media);

  const date = document.createElement('span');
  date.className = 'media-card__date';
  date.textContent = item.date.replace(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/, (_, y, m, d) =>
    d ? `${y}-${m}-${d}` : `${y}-${m}`,
  );
  const title = document.createElement('span');
  title.className = 'media-card__title line-clamp-2';
  title.textContent = item.title;
  button.append(date, title);
  cell.append(button);
  return cell;
}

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
    { rootMargin: '200px', threshold: 0 },
  );
  observer.observe(sentinel);
  return observer;
}

/** grouped 布局：哨兵滚动进入视窗时解锁后续分组 */
function initGrouped(sentinel: HTMLElement | null, end: HTMLElement | null): void {
  const container = document.querySelector<HTMLElement>('[data-groups]');
  if (!container) return;
  const groups = Array.from(container.querySelectorAll<HTMLElement>('[data-lazy-group]'));
  if (!groups.length) return;

  let observer: IntersectionObserver | undefined;
  const pending = (): HTMLElement[] =>
    groups.filter((group) => group.classList.contains('is-lazy'));

  const finish = (): void => {
    observer?.disconnect();
    observer = undefined;
    if (sentinel) sentinel.hidden = true;
    if (end) end.hidden = false;
  };

  const revealNext = (): void => {
    pending()
      .slice(0, GROUP_BATCH)
      .forEach((group) => group.classList.remove('is-lazy'));
    if (!pending().length) finish();
  };

  /**
   * 按当前 DOM 顺序重设首批可见分组并重启哨兵。
   * 排序切换后旧日期可能排到前面，必须重新决定哪些分组处于懒加载状态。
   */
  const resetToFirstBatch = (): void => {
    Array.from(container.querySelectorAll<HTMLElement>('[data-lazy-group]')).forEach(
      (group, index) => group.classList.toggle('is-lazy', index >= GROUP_BATCH),
    );
    observer?.disconnect();
    observer = undefined;
    if (!pending().length) {
      finish();
      return;
    }
    if (sentinel) sentinel.hidden = false;
    if (end) end.hidden = true;
    observer = observeSentinel(sentinel, revealNext, () => {
      groups.forEach((group) => group.classList.remove('is-lazy'));
      finish();
    });
  };

  resetToFirstBatch();
  document.addEventListener('gallery:groups-resorted', resetToFirstBatch);
}

/** flat 布局：哨兵滚动进入视窗时 fetch 静态分片并追加卡片 */
function initFlat(sentinel: HTMLElement | null, end: HTMLElement | null): void {
  const grid = document.querySelector<HTMLElement>('[data-flat-grid]');
  if (!grid) return;
  const category = grid.dataset.category;
  const lang = grid.dataset.lang ?? 'zh';
  if (!category) return;
  const container = grid.querySelector<HTMLElement>('[data-group-grid]');
  if (!container) return;

  let chunk = 1;
  let loading = false;
  let finished = false;
  let observer: IntersectionObserver | undefined;

  const finish = (): void => {
    finished = true;
    observer?.disconnect();
    observer = undefined;
    if (sentinel) sentinel.hidden = true;
    if (end) end.hidden = false;
  };

  const loadNext = async (): Promise<void> => {
    if (loading || finished) return;
    loading = true;
    if (sentinel) sentinel.hidden = true;
    const skeleton = createSkeleton(12);
    container.before(skeleton);
    const base = import.meta.env.BASE_URL.replace(/\/$/, '');
    try {
      const response = await fetch(`${base}/data/${category}-${lang}-${chunk}.json`);
      if (!response.ok) {
        finish();
        return;
      }
      const payloadChunk = (await response.json()) as { items: ClientItem[] };
      const entries = payloadChunk.items ?? [];
      if (!entries.length) {
        finish();
        return;
      }
      // payload.items 已全量内嵌（弹窗定位用），此处只延迟渲染 DOM
      const fragment = document.createDocumentFragment();
      entries.forEach((item) => fragment.append(buildCard(item)));
      container.append(fragment);
      chunk += 1;
      skeleton.remove();
      document.dispatchEvent(new CustomEvent('gallery:items-added'));
      if (entries.length < 12) {
        finish();
      } else if (sentinel) {
        sentinel.hidden = false; // 继续观察下一批
      }
    } catch {
      finish();
    } finally {
      skeleton.remove();
      loading = false;
    }
  };

  if (sentinel) sentinel.hidden = false;
  if (end) end.hidden = true;
  observer = observeSentinel(
    sentinel,
    () => void loadNext(),
    () => {
      // 不支持 IO：拉取全部剩余分片
      void (async () => {
        while (!finished) await loadNext();
      })();
    },
  );
}

export function initLazyGroups(): void {
  const root = document.querySelector<HTMLElement>('[data-layout]');
  const layout = root?.dataset.layout;
  const sentinel = document.querySelector<HTMLElement>('[data-page-sentinel]');
  const end = document.querySelector<HTMLElement>('[data-page-end]');
  if (layout === 'grouped') initGrouped(sentinel, end);
  else if (layout === 'flat') initFlat(sentinel, end);
}
