/** 每次滚动加载的日期分组数量 */
const BATCH_SIZE = 2;

/**
 * 分类页分组级懒加载
 * 首屏只显示前 N 个日期分组（其余带 .is-lazy 隐藏），页面底部哨兵进入视窗时
 * 分批解锁后续分组；全部加载后移除哨兵并显示「已加载全部」。
 * 仅做 DOM show/hide，无网络请求；筛选 / 搜索生效时由 CSS 直接展示全部分组。
 */
export function initLazyGroups(): void {
  const container = document.querySelector<HTMLElement>('[data-groups]');
  if (!container) return;

  const groups = Array.from(container.querySelectorAll<HTMLElement>('[data-lazy-group]'));
  const sentinel = document.querySelector<HTMLElement>('[data-groups-sentinel]');
  const end = document.querySelector<HTMLElement>('[data-groups-end]');
  const pending = (): HTMLElement[] =>
    groups.filter((group) => group.classList.contains('is-lazy'));

  if (!pending().length) return;

  let observer: IntersectionObserver | undefined;

  const finish = (): void => {
    observer?.disconnect();
    observer = undefined;
    if (sentinel) sentinel.hidden = true;
    if (end) end.hidden = false;
  };

  const revealNext = (): void => {
    pending()
      .slice(0, BATCH_SIZE)
      .forEach((group) => group.classList.remove('is-lazy'));
    if (!pending().length) finish();
  };

  // 不支持 IO 的环境直接全部展示，避免内容不可见
  if (!sentinel || !('IntersectionObserver' in window)) {
    groups.forEach((group) => group.classList.remove('is-lazy'));
    finish();
    return;
  }

  sentinel.hidden = false;
  observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) revealNext();
    },
    { rootMargin: '200px', threshold: 0 },
  );
  observer.observe(sentinel);
}
