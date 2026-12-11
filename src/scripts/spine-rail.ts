/**
 * 书脊轨道横向发现性（规范 §6.2.3）。
 *
 * - 两侧 56px 渐隐由 CSS 伪元素绘制，滚到端点时对应侧消失（`.at-start` / `.at-end`）；
 * - ≥1024px 且 hover-capable 才显示 44×44 圆形箭头，端点 `disabled` + `opacity:.35`；
 * - 轨道 `tabindex="0"` + `role="region"`，聚焦时 ←/→ 滚动一卡宽；
 * - 触屏不显示箭头（原生惯性滚动 + snap 已足够，箭头只会挡住书脊）。
 *
 * 首次进入 150ms 后才让渐隐出现：避免首屏 SSR 直出时两侧先闪过一条灰边。
 */
export function initSpineRail(): void {
  const rails = Array.from(document.querySelectorAll<HTMLElement>('[data-spine-rail]'));

  rails.forEach((rail) => {
    // 幂等：同一轨道重复初始化直接跳过，避免 scroll 监听叠加
    if (rail.dataset.railBound === '1') return;
    const track = rail.querySelector<HTMLElement>('[data-spine-rail-track]');
    if (!track) return;
    rail.dataset.railBound = '1';

    const prev = rail.querySelector<HTMLButtonElement>('[data-spine-rail-prev]');
    const next = rail.querySelector<HTMLButtonElement>('[data-spine-rail-next]');

    /** 端点判定留 1px 容差：高分屏 scrollLeft 常出现小数 */
    const atStart = (): boolean => track.scrollLeft <= 1;
    const atEnd = (): boolean => track.scrollLeft + track.clientWidth >= track.scrollWidth - 1;

    /** 同步端点状态：渐隐类名 + 箭头 disabled */
    const sync = (): void => {
      const start = atStart();
      const end = atEnd();
      // 无溢出时两端都算端点：渐隐全部隐藏，箭头整体禁用
      const overflow = track.scrollWidth > track.clientWidth + 1;
      rail.classList.toggle('at-start', start || !overflow);
      rail.classList.toggle('at-end', end || !overflow);
      // 无溢出时箭头没有意义（规范 §6.2.6：条目不足一行不出现箭头），整体隐藏
      rail.classList.toggle('no-overflow', !overflow);
      // 无溢出时箭头没有意义（规范 §6.2.6：条目不足一行不出现箭头），整体隐藏
      rail.classList.toggle('no-overflow', !overflow);
      if (prev) prev.disabled = start || !overflow;
      if (next) next.disabled = end || !overflow;
    };

    /** 一卡宽：书脊宽度由字体决定，直接量首个子元素；量不到时用兜底值 */
    const step = (): number => {
      const first = track.querySelector<HTMLElement>(':scope > *');
      const width = first?.getBoundingClientRect().width ?? 0;
      return width > 24 ? width : 64;
    };

    const scrollByCard = (delta: number): void => {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      track.scrollBy({ left: delta * step(), behavior: reduce ? 'auto' : 'smooth' });
    };

    prev?.addEventListener('click', () => scrollByCard(-1));
    next?.addEventListener('click', () => scrollByCard(1));

    // 键盘：轨道聚焦时 ←/→ 滚动一卡宽；卡片仍是 Tab 目标，Enter 直接跳转详情页
    track.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      scrollByCard(event.key === 'ArrowLeft' ? -1 : 1);
    });

    track.addEventListener('scroll', sync, { passive: true });
    // 视窗变化会改变溢出量（卡片固定宽度，但可视宽度变了）
    window.addEventListener('resize', sync, { passive: true });

    sync();
    // 150ms 后渐隐才出现（规范 §6.2.3 提示项）
    window.setTimeout(() => rail.classList.add('is-ready'), 150);
  });
}
