/**
 * 书脊轨道横向发现性（规范 §6.2.3）。
 *
 * - 两侧 56px 渐隐由 CSS 伪元素绘制，滚到端点时对应侧消失（`.at-start` / `.at-end`）；
 * - ≥1024px 且 hover-capable 才显示 44×44 圆形箭头，端点 `disabled` + `opacity:.35`；
 * - 轨道 `tabindex="0"`，聚焦时 ←/→ 滚动一卡宽；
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

    // ---- 桌面拖拽横滚（鼠标按住书脊左右拖；触屏保留原生滑动，不启用）----
    const dragQuery = window.matchMedia('(pointer: fine) and (min-width: 1024px)');
    let dragging = false;
    let activePointer = -1;
    let startX = 0;
    let startScrollLeft = 0;
    /** 本次按下后的最大位移，用于区分「点击」与「拖拽」 */
    let maxDelta = 0;
    /** 拖拽刚结束时吞掉一次 click，避免拖完误开作品详情页 */
    let suppressClick = false;

    /** 拖拽视觉：cursor grabbing + 关吸附 + 禁选中（轨道样式定义在页面内，这里用内联兜底） */
    const setDragVisual = (active: boolean): void => {
      track.classList.toggle('is-dragging', active);
      track.style.cursor = active ? 'grabbing' : '';
      track.style.scrollSnapType = active ? 'none' : '';
      track.style.userSelect = active ? 'none' : '';
    };

    const onPointerMove = (event: PointerEvent): void => {
      if (!dragging || event.pointerId !== activePointer) return;
      const dx = event.clientX - startX;
      const delta = Math.abs(dx);
      if (delta > maxDelta) maxDelta = delta;
      if (event.cancelable) event.preventDefault();
      track.scrollLeft = startScrollLeft - dx;
    };

    const endDrag = (): void => {
      if (!dragging) return;
      dragging = false;
      activePointer = -1;
      setDragVisual(false);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
      window.removeEventListener('blur', endDrag);
      // >6px 视为拖拽：立即到来的 click 要被吞掉；下一帧后失效，避免误伤后续点击
      if (maxDelta > 6) {
        suppressClick = true;
        // click 在 pointerup 之后作为独立任务派发，0ms 会先于 click 执行，故给 300ms 窗口
        window.setTimeout(() => {
          suppressClick = false;
        }, 300);
      }
    };

    track.addEventListener('pointerdown', (event) => {
      if (!dragQuery.matches || event.button !== 0) return;
      // 不在这里 preventDefault：部分浏览器会连带吞掉后续 click，导致「点不开作品」。
      // 原生拖图改用 img[draggable=false] + dragstart 拦截 + user-select:none 解决。
      dragging = true;
      activePointer = event.pointerId;
      startX = event.clientX;
      startScrollLeft = track.scrollLeft;
      maxDelta = 0;
      suppressClick = false;
      setDragVisual(true);
      // 挂在 window 上而非用 pointer capture：移出轨道仍可跟手，且不影响子链接的 click 命中
      window.addEventListener('pointermove', onPointerMove, { passive: false });
      window.addEventListener('pointerup', endDrag);
      window.addEventListener('pointercancel', endDrag);
      window.addEventListener('blur', endDrag);
    });

    // 兜底：无论位移多少，一律禁止原生 dragstart（链接/图片幽灵）。
    // 卡片跳转走 click，不依赖原生拖拽，因此无条件拦截是安全的。
    track.addEventListener('dragstart', (event) => event.preventDefault(), true);
    // 触屏长按可能弹系统菜单，桌面拖拽时禁掉上下文菜单
    track.addEventListener(
      'contextmenu',
      (event) => {
        if (dragging) event.preventDefault();
      },
      true,
    );

    // 拖拽结束后的首次 click 在捕获阶段拦下：preventDefault 阻止导航，stopPropagation 阻止卡片点击
    track.addEventListener(
      'click',
      (event) => {
        if (!suppressClick) return;
        suppressClick = false;
        event.preventDefault();
        event.stopPropagation();
      },
      true,
    );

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
