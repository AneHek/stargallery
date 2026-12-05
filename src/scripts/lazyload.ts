/**
 * 用 IntersectionObserver 把 data-src 切换到 src、把 data-bg 设为背景图，
 * 提前 300px 预加载；不支持 IO 的环境直接全部加载
 */
export function initLazyLoad(root: ParentNode = document): void {
  const images = Array.from(root.querySelectorAll<HTMLImageElement>('img[data-src]'));
  const backgrounds = Array.from(root.querySelectorAll<HTMLElement>('[data-bg]'));

  const loadImage = (img: HTMLImageElement): void => {
    const src = img.dataset.src;
    if (!src) return;
    img.src = src;
    img.removeAttribute('data-src');
    img.addEventListener('load', () => img.classList.add('loaded'), { once: true });
    img.addEventListener('error', () => img.classList.add('error'), { once: true });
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
