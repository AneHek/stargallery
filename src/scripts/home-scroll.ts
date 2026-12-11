/**
 * 首页滚动联动
 * - 首屏可见比 < 0.3 → `body.is-scrolled`（海报字离场，CSS 在 HeroName 内已有）
 * - 首屏可见比 < 0.7 → 滚动提示加 `is-hidden` 淡出
 * - 第二屏进入视窗约 30% → 图片与信息行入场
 * IO 不可用或 reduced-motion 时直接展示最终状态（保留原有降级）
 */
export function initHomeScroll(): void {
  // 幂等保护：重复初始化只保留一次监听
  if (document.documentElement.dataset.homeScroll === 'ready') return;
  document.documentElement.dataset.homeScroll = 'ready';

  const hero = document.querySelector<HTMLElement>('[data-hero]');
  const hint = document.querySelector<HTMLElement>('[data-scroll-hint]');
  const secondScreen = document.querySelector<HTMLElement>('[data-second-screen]');
  const lines = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal-line]'));
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** 按首屏可见比同步滚动提示的淡出状态 */
  const syncHint = (visibleRatio: number): void => {
    hint?.classList.toggle('is-hidden', visibleRatio < 0.7);
  };

  if (reducedMotion || !('IntersectionObserver' in window)) {
    document.body.classList.add('is-scrolled');
    syncHint(0);
    secondScreen?.classList.add('is-active');
    lines.forEach((line) => line.classList.add('is-visible'));
    return;
  }

  if (hero) {
    const heroObserver = new IntersectionObserver(
      ([entry]) => {
        const ratio = entry.intersectionRatio;
        document.body.classList.toggle('is-scrolled', ratio < 0.3);
        syncHint(ratio);
      },
      // 0.3 控制海报字离场，0.7 控制滚动提示淡出，两个阈值都必须观察
      { threshold: [0, 0.3, 0.7] },
    );
    heroObserver.observe(hero);
  } else {
    syncHint(1);
  }

  if (secondScreen) {
    // 第二屏进入视窗约 30% 后再触发入场动画，避免刚开始滚就动、观感过快
    const screenObserver = new IntersectionObserver(
      (entries, observer) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        secondScreen.classList.add('is-active');
        observer.disconnect();
      },
      { threshold: 0.3 },
    );
    screenObserver.observe(secondScreen);
  }

  const lineObserver = new IntersectionObserver(
    (entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        (entry.target as HTMLElement).classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    },
    { threshold: 0.3 },
  );
  lines.forEach((line) => lineObserver.observe(line));
}
