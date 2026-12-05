/** 自动播放间隔（毫秒）：v4.0 由 5s 调整为 4s */
const AUTOPLAY_INTERVAL = 4000;

/**
 * 初始化首屏轮播：4s 自动播放 + 箭头/圆点手动切换
 * - 鼠标悬停不暂停（仅后台标签页 / prefers-reduced-motion 时暂停或不启动）
 * - 手动切换后按 4s 重新计时
 */
export function initCarousel(root: HTMLElement): void {
  const slides = Array.from(root.querySelectorAll<HTMLElement>('[data-slide]'));
  if (slides.length === 0) return;

  const dots = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-dot]'));
  const prev = root.querySelector<HTMLButtonElement>('[data-carousel-prev]');
  const next = root.querySelector<HTMLButtonElement>('[data-carousel-next]');
  const counter = root.querySelector<HTMLElement>('[data-carousel-counter]');
  const counterTemplate = root.dataset.counterTemplate ?? '{current} / {total}';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let index = 0;
  let timer: number | undefined;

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
    if (reducedMotion || slides.length < 2 || document.hidden) return;
    stop();
    timer = window.setInterval(() => go(index + 1), AUTOPLAY_INTERVAL);
  };

  /** 切换到指定索引；手动与自动切换都会重新计时 */
  function go(target: number): void {
    index = (target + slides.length) % slides.length;
    render();
    start();
  }

  prev?.addEventListener('click', () => go(index - 1));
  next?.addEventListener('click', () => go(index + 1));
  dots.forEach((dot, dotIndex) => dot.addEventListener('click', () => go(dotIndex)));

  // 标签页切到后台时暂停，回到前台恢复；鼠标悬停不影响自动播放
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else start();
  });

  render();
  start();
}
