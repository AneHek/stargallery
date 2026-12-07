/**
 * 用 IntersectionObserver 把 data-src 切换到 src、把 data-bg 设为背景图，
 * 提前 300px 预加载；图片加载完成后再移除 data-src，便于 CSS 控制淡入；
 * 不支持 IO 的环境直接全部加载
 */
export function initLazyLoad(root: ParentNode = document): void {
  const images = Array.from(root.querySelectorAll<HTMLImageElement>('img[data-src]'));
  const backgrounds = Array.from(root.querySelectorAll<HTMLElement>('[data-bg]'));

  /** 懒加载图片：加载期间保留 data-src 以隐藏占位图，完成后标记 loaded 再显示 */
  const loadImage = (img: HTMLImageElement): void => {
    const src = img.dataset.src;
    if (!src) return;
    img.addEventListener(
      'load',
      () => {
        img.classList.add('loaded');
        img.removeAttribute('data-src');
      },
      { once: true },
    );
    img.addEventListener(
      'error',
      () => {
        img.classList.add('error');
        img.removeAttribute('data-src');
        // v5：失败统一显示三语占位图，避免死循环
        const fallback = img.dataset.fallback;
        if (fallback && img.src !== fallback) {
          img.dataset.fallbackApplied = '1';
          img.src = fallback;
        }
      },
      { once: true },
    );
    img.src = src;
  };

  /** 背景图懒加载：用于书脊角色照等以 background 呈现的图片 */
  const loadBackground = (element: HTMLElement): void => {
    const url = element.dataset.bg;
    if (!url) return;
    element.style.backgroundImage = `url("${url}")`;
    element.removeAttribute('data-bg');
  };

  const targets: HTMLElement[] = [...images, ...backgrounds];

  if (!('IntersectionObserver' in window)) {
    images.forEach(loadImage);
    backgrounds.forEach(loadBackground);
    return;
  }

  const observer = new IntersectionObserver(
    (entries, activeObserver) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const target = entry.target as HTMLElement;
        if (target instanceof HTMLImageElement) loadImage(target);
        else loadBackground(target);
        activeObserver.unobserve(target);
      });
    },
    { rootMargin: '300px', threshold: 0 },
  );

  targets.forEach((target) => observer.observe(target));
}
