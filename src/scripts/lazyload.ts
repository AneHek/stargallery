/**
 * 用 IntersectionObserver 监听 data-src / data-bg，提前 300px 交给统一图片队列
 * （最多 4 个并行请求）；图片加载完成后再移除 data-src，便于 CSS 控制淡入；
 * 不支持 IO 的环境直接全部入队（仍受并发上限约束）。
 */
import { enqueueBackgroundLoad, enqueueImageLoad } from './image-queue';

/**
 * 初始化懒加载：目标进入预加载范围后入队，由队列按并发上限逐个加载。
 * @param root 观察范围，默认整个文档
 */
export function initLazyLoad(root: ParentNode = document): void {
  const images = Array.from(root.querySelectorAll<HTMLImageElement>('img[data-src]'));
  const backgrounds = Array.from(root.querySelectorAll<HTMLElement>('[data-bg]'));

  if (!('IntersectionObserver' in window)) {
    images.forEach(enqueueImageLoad);
    backgrounds.forEach(enqueueBackgroundLoad);
    return;
  }

  const observer = new IntersectionObserver(
    (entries, activeObserver) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const target = entry.target as HTMLElement;
        if (target instanceof HTMLImageElement) enqueueImageLoad(target);
        else enqueueBackgroundLoad(target);
        activeObserver.unobserve(target);
      });
    },
    { rootMargin: '300px', threshold: 0 },
  );

  const targets: HTMLElement[] = [...images, ...backgrounds];
  targets.forEach((target) => observer.observe(target));
}
