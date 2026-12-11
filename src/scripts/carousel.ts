/** 自动播放间隔（毫秒）：v4.0 由 5s 调整为 4s */
const AUTOPLAY_INTERVAL = 4000;

/** 触屏横滑阈值：水平位移 ≥40px 且纵向位移 <30px 才判定为切图手势 */
const SWIPE_MIN_X = 40;
const SWIPE_MAX_Y = 30;

/**
 * 初始化首屏轮播：4s 自动播放 + 箭头/圆点/暂停按钮切换 + 触屏横滑
 * - 鼠标悬停不暂停（规范 D1）；后台标签页仍暂停
 * - 暂停按钮手动暂停优先级最高；焦点进入轮播（focusin）暂停，焦点离开（focusout）恢复
 * - prefers-reduced-motion 不启动自动播放（并隐藏暂停按钮）
 * - 仅 1 张图时不自动播放，箭头/圆点/计数/暂停按钮全部隐藏
 */
export function initCarousel(root: HTMLElement): void {
  const slides = Array.from(root.querySelectorAll<HTMLElement>('[data-slide]'));
  if (slides.length === 0) return;
  // 幂等保护：重复调用不重复绑定事件
  if (root.dataset.carouselBound === '1') return;
  root.dataset.carouselBound = '1';

  const dots = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-dot]'));
  const dotsGroup = root.querySelector<HTMLElement>('[data-carousel-dots]');
  const prev = root.querySelector<HTMLButtonElement>('[data-carousel-prev]');
  const next = root.querySelector<HTMLButtonElement>('[data-carousel-next]');
  const toggle = root.querySelector<HTMLButtonElement>('[data-carousel-toggle]');
  const pauseIcon = root.querySelector<HTMLElement>('[data-carousel-icon-pause]');
  const playIcon = root.querySelector<HTMLElement>('[data-carousel-icon-play]');
  const counter = root.querySelector<HTMLElement>('[data-carousel-counter]');
  const counterTemplate = root.dataset.counterTemplate ?? '{current} / {total}';
  // 文案由 Astro 模板通过 data-* 下发，脚本不硬编码任何语言
  const labelPause = root.dataset.labelPause ?? '';
  const labelPlay = root.dataset.labelPlay ?? '';
  const single = slides.length < 2;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let index = 0;
  let timer: number | undefined;
  /** 用户点击暂停按钮后的手动暂停（优先级最高，焦点离开也不恢复） */
  let manualPaused = false;
  /** 焦点位于轮播内部：键盘用户操作时暂停，避免内容被切走 */
  let focusPaused = false;

  /** 当前是否允许自动播放 */
  const canAutoplay = (): boolean =>
    !single && !reducedMotion && !manualPaused && !focusPaused && !document.hidden;

  /** 回填当前张数 / 当前 slide 与圆点状态 */
  const render = (): void => {
    slides.forEach((slide, slideIndex) => {
      slide.classList.toggle('is-active', slideIndex === index);
      slide.setAttribute('aria-hidden', slideIndex === index ? 'false' : 'true');
    });
    dots.forEach((dot, dotIndex) => {
      const active = dotIndex === index;
      dot.classList.toggle('is-active', active);
      if (active) dot.setAttribute('aria-current', 'true');
      else dot.removeAttribute('aria-current');
    });
    if (counter) {
      counter.textContent = counterTemplate
        .replace('{current}', String(index + 1))
        .replace('{total}', String(slides.length));
    }
  };

  const stop = (): void => {
    if (timer !== undefined) {
      window.clearInterval(timer);
      timer = undefined;
    }
  };

  const start = (): void => {
    stop();
    if (!canAutoplay()) return;
    timer = window.setInterval(() => go(index + 1), AUTOPLAY_INTERVAL);
  };

  /** 同步暂停/播放按钮的图标、aria-label 与 aria-pressed（pressed = 已暂停） */
  const renderToggle = (): void => {
    if (!toggle) return;
    toggle.setAttribute('aria-pressed', manualPaused ? 'true' : 'false');
    toggle.setAttribute('aria-label', manualPaused ? labelPlay : labelPause);
    // 图标为 SVG：Astro 的 SVGAttributes 不含 hidden，统一用 is-off 类切换显示
    pauseIcon?.classList.toggle('is-off', manualPaused);
    playIcon?.classList.toggle('is-off', !manualPaused);
  };

  /** 切换到指定索引；手动与自动切换都会重新计时 */
  function go(target: number): void {
    index = (target + slides.length) % slides.length;
    render();
    start();
  }

  // 仅 1 张图：不自动播放，隐藏箭头、圆点组、计数与暂停按钮
  if (single) {
    if (prev) prev.hidden = true;
    if (next) next.hidden = true;
    if (dotsGroup) dotsGroup.hidden = true;
    if (counter) counter.hidden = true;
    if (toggle) toggle.hidden = true;
  }
  // reduced-motion：没有自动播放，暂停按钮无意义
  if (reducedMotion && toggle) toggle.hidden = true;

  prev?.addEventListener('click', () => go(index - 1));
  next?.addEventListener('click', () => go(index + 1));
  dots.forEach((dot, dotIndex) => dot.addEventListener('click', () => go(dotIndex)));

  toggle?.addEventListener('click', () => {
    manualPaused = !manualPaused;
    renderToggle();
    if (manualPaused) {
      stop();
      return;
    }
    // 显式恢复播放时解除焦点暂停，避免按钮自身仍持有焦点导致无法启动
    focusPaused = false;
    start();
  });

  // 焦点进入暂停、离开恢复（焦点在轮播内部移动时不算离开）
  root.addEventListener('focusin', () => {
    if (focusPaused) return;
    focusPaused = true;
    stop();
  });
  root.addEventListener('focusout', (event) => {
    const nextTarget = (event as FocusEvent).relatedTarget;
    if (nextTarget instanceof Node && root.contains(nextTarget)) return;
    focusPaused = false;
    start();
  });

  // 标签页切到后台时暂停，回到前台恢复；鼠标悬停不影响自动播放
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else start();
  });

  // D12 触屏手势：横向位移 ≥40px 且纵向位移 <30px 才切图，纵向滚动优先
  let startX = 0;
  let startY = 0;
  let tracking = false;

  root.addEventListener(
    'touchstart',
    (event) => {
      if (event.touches.length !== 1) {
        tracking = false;
        return;
      }
      tracking = true;
      startX = event.touches[0].clientX;
      startY = event.touches[0].clientY;
    },
    { passive: true },
  );

  root.addEventListener(
    'touchmove',
    (event) => {
      if (!tracking || event.touches.length !== 1) return;
      // 纵向位移已超阈值：判定为纵向滚动，放弃本次横滑
      if (Math.abs(event.touches[0].clientY - startY) >= SWIPE_MAX_Y) tracking = false;
    },
    { passive: true },
  );

  root.addEventListener(
    'touchend',
    (event) => {
      if (!tracking) return;
      tracking = false;
      const touch = event.changedTouches[0];
      if (!touch) return;
      const deltaX = touch.clientX - startX;
      const deltaY = touch.clientY - startY;
      if (Math.abs(deltaX) < SWIPE_MIN_X || Math.abs(deltaY) >= SWIPE_MAX_Y) return;
      go(index + (deltaX < 0 ? 1 : -1));
    },
    { passive: true },
  );

  renderToggle();
  render();
  start();
}
