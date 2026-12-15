/**
 * 列表图片加载并发队列（v4.22）。
 *
 * 背景：列表缩略图多为 https 外链（如 img.youtube.com），同时发出大量同源请求
 * 可能被服务端限流导致部分请求失败；而 `<img>` 加载失败后不会自动重新获取。
 * 因此懒加载列表图片统一走本队列，最多允许 4 个请求并行，完成后再放行下一个。
 */

/** 同时进行的图片请求上限 */
export const MAX_IMAGE_CONCURRENCY = 4;

/** 队列任务：start 内发起加载，并在 load / error 时调用 release 释放槽位 */
interface ImageTask {
  start: () => void;
}

const queue: ImageTask[] = [];
let active = 0;

/** 持续启动队头任务，直到达到并发上限或队列为空 */
function pump(): void {
  while (active < MAX_IMAGE_CONCURRENCY && queue.length > 0) {
    const task = queue.shift();
    if (!task) break;
    active += 1;
    task.start();
  }
}

/** 释放一个并发槽位并继续下一个排队任务 */
function release(): void {
  active = Math.max(0, active - 1);
  pump();
}

/** 入队去重：同一节点只允许排入一次（IO 与解锁脚本可能同时触发） */
function claim(element: HTMLElement): boolean {
  if (element.dataset.imgQueued === '1') return false;
  element.dataset.imgQueued = '1';
  return true;
}

/**
 * 懒加载 `<img data-src>`：进入队列后按最多 4 并发加载。
 * 加载期间保留 data-src 以隐藏占位图；load 后加 .loaded、error 后加 .error 并切换 data-fallback，
 * 两者完成后移除 data-src 并释放槽位。
 * @param img 待加载的图片节点
 */
export function enqueueImageLoad(img: HTMLImageElement): void {
  const src = img.dataset.src;
  if (!src || !claim(img)) return;
  queue.push({
    start: () => {
      img.addEventListener(
        'load',
        () => {
          img.classList.add('loaded');
          img.removeAttribute('data-src');
          release();
        },
        { once: true },
      );
      img.addEventListener(
        'error',
        () => {
          img.classList.add('error');
          img.removeAttribute('data-src');
          const fallback = img.dataset.fallback;
          if (fallback && img.src !== fallback) {
            img.dataset.fallbackApplied = '1';
            img.src = fallback;
          }
          release();
        },
        { once: true },
      );
      // 已由 IO 判定进入视口附近；改 eager 防止原生懒加载占着槽位却迟迟不发请求
      img.loading = 'eager';
      img.src = src;
    },
  });
  pump();
}

/**
 * 懒加载背景图 `[data-bg]`：通过游离 Image 探测并共享同一并发队列。
 * 加载成功后写入 backgroundImage 并移除 data-bg；失败也会释放槽位。
 * @param element 目标节点
 */
export function enqueueBackgroundLoad(element: HTMLElement): void {
  const url = element.dataset.bg;
  if (!url || !claim(element)) return;
  queue.push({
    start: () => {
      const probe = new Image();
      const finish = (apply: boolean): void => {
        if (apply) element.style.backgroundImage = `url("${url}")`;
        element.removeAttribute('data-bg');
        release();
      };
      probe.addEventListener('load', () => finish(true), { once: true });
      probe.addEventListener('error', () => finish(false), { once: true });
      probe.decoding = 'async';
      probe.src = url;
    },
  });
  pump();
}
