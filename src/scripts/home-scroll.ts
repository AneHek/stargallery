/** 监听首屏可见性切换 Header 名字，并逐行显示第二屏个人信息 */
export function initHomeScroll(): void {
  const hero = document.querySelector<HTMLElement>('[data-hero]');
  const secondScreen = document.querySelector<HTMLElement>('[data-second-screen]');
  const lines = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal-line]'));
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reducedMotion || !('IntersectionObserver' in window)) {
    document.body.classList.add('is-scrolled');
    secondScreen?.classList.add('is-active');
    lines.forEach((line) => line.classList.add('is-visible'));
    return;
  }

  if (hero) {
    const heroObserver = new IntersectionObserver(
      ([entry]) => {
        document.body.classList.toggle('is-scrolled', entry.intersectionRatio < 0.3);
      },
      { threshold: [0, 0.3, 0.7] },
    );
    heroObserver.observe(hero);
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
