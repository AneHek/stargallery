/** 初始化日期分组「查看所有」展开与分组内哨兵加载 */
export function initDateGroups(): void {
  const groups = Array.from(document.querySelectorAll<HTMLElement>('[data-group]'));

  groups.forEach((group) => {
    const toggle = group.querySelector<HTMLButtonElement>('[data-group-toggle]');
    const viewport = group.querySelector<HTMLElement>('[data-group-viewport]');
    const grid = group.querySelector<HTMLElement>('[data-group-grid]');
    const sentinel = group.querySelector<HTMLElement>('[data-sentinel]');
    const end = group.querySelector<HTMLElement>('[data-group-end]');
    const cells = Array.from(group.querySelectorAll<HTMLElement>('[data-group-cell]'));
    if (!toggle || !viewport) return;

    const viewAllLabel = toggle.dataset.viewAll ?? '';
    const collapseLabel = toggle.dataset.collapse ?? '';
    const initiallyPending = new Set(
      cells.filter((cell) => cell.classList.contains('is-pending')),
    );
    let expanded = false;
    let observer: IntersectionObserver | undefined;

    const pending = (): HTMLElement[] =>
      cells.filter((cell) => cell.classList.contains('is-pending'));

    /** 每次按当前断点的列数解锁一行 */
    const batchSize = (): number => {
      const cols = Number(
        grid ? window.getComputedStyle(grid).getPropertyValue('--cols') : NaN,
      );
      return Number.isFinite(cols) && cols > 0 ? cols : 2;
    };

    const cleanup = (): void => {
      observer?.disconnect();
      observer = undefined;
      if (sentinel) sentinel.hidden = true;
      if (end) end.hidden = false;
    };

    const revealNext = (): void => {
      const locked = pending();
      if (!locked.length) {
        cleanup();
        return;
      }
      locked.slice(0, batchSize()).forEach((cell) => cell.classList.remove('is-pending'));
      if (!pending().length) cleanup();
    };

    /** 哨兵进入视窗时加载当前分组剩余内容（页面级滚动，不跨分组） */
    const watch = (): void => {
      if (!sentinel || !('IntersectionObserver' in window)) {
        revealNext();
        return;
      }
      observer?.disconnect();
      sentinel.hidden = false;
      if (end) end.hidden = true;
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) revealNext();
        },
        { rootMargin: '120px', threshold: 0 },
      );
      observer.observe(sentinel);
    };

    const collapseGroup = (): void => {
      expanded = false;
      group.classList.remove('is-expanded');
      toggle.textContent = viewAllLabel;
      toggle.setAttribute('aria-expanded', 'false');
      observer?.disconnect();
      observer = undefined;
      if (sentinel) sentinel.hidden = true;
      if (end) end.hidden = true;
      cells.forEach((cell) => {
        if (initiallyPending.has(cell)) cell.classList.add('is-pending');
      });
    };

    toggle.addEventListener('click', () => {
      if (expanded) {
        collapseGroup();
        return;
      }
      expanded = true;
      group.classList.add('is-expanded');
      toggle.textContent = collapseLabel;
      toggle.setAttribute('aria-expanded', 'true');
      if (pending().length) watch();
      else cleanup();
    });
  });
}
