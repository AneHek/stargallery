/**
 * 列表图片加载并发队列（v4.22）。
 *
 * 背景：列表缩略图多为 https 外链（如 img.youtube.com），同时发出大量同源请求
 * 可能被服务端限流导致部分请求失败；而 `<img>` 加载失败后不会自动重新获取。
 * 因此懒加载列表图片统一走本队列，最多允许 4 个请求并行，完成后再放行下一个。
 */
import { youtubePosterFallback } from '../lib/video-providers';

/** 本地编辑服务地址（scripts/with-editor.mjs 随 dev 启动） */
const EDITOR_API = 'http://127.0.0.1:4329';

/** 已上报过的失效封面，避免同一 URL 重复请求 */
const reportedPosters = new Set<string>();

/**
 * dev 模式：把失效的 YouTube 封面回写进内容 JSON，并立即替换当前图片地址。
 * @param from 缺规格的原封面地址
 * @param to 兜底后的封面地址
 */
function reportYoutubePosterFix(from: string, to: string): void {
  if (reportedPosters.has(from)) return;
  reportedPosters.add(from);
  void fetch(`${EDITOR_API}/api/edit/poster`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to }),
  })
    .then(async (res) => {
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; error?: string; updated?: number }
        | null;
      if (!res.ok || !data?.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
      console.info(`[YouTube 封面] 已回写 JSON（${data.updated ?? 0} 处）：${from} → ${to}`);
    })
    .catch((error: unknown) => {
      reportedPosters.delete(from);
      console.warn(
        `[YouTube 封面] 回写 JSON 失败：${error instanceof Error ? error.message : String(error)}`,
      );
    });
}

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
 * dev 模式下在既有 load 回调里按实际像素尺寸识别 YouTube 缺规格占位图，
 * 命中时改用 hqdefault 重新加载并回写内容 JSON。
 * @param img 待加载的图片节点
 */
export function enqueueImageLoad(img: HTMLImageElement): void {
  const src = img.dataset.src;
  if (!src || !claim(img)) return;
  queue.push({
    start: () => {
      let settled = false;
      const finishLoad = (): void => {
        if (settled) return;
        settled = true;
        img.classList.add('loaded');
        img.removeAttribute('data-src');
        release();
      };
      const onLoad = (): void => {
        // dev：加载完成即检查是否为 YouTube 缺规格返回的 120×90 占位图
        if (import.meta.env.DEV && img.dataset.ytPosterFixed !== '1') {
          const from = img.currentSrc || img.src;
          const fallback = youtubePosterFallback(from, img.naturalWidth, img.naturalHeight);
          if (fallback) {
            img.dataset.ytPosterFixed = '1';
            if (img.dataset.src) img.dataset.src = fallback;
            img.src = fallback;
            reportYoutubePosterFix(from, fallback);
            img.addEventListener('load', onLoad, { once: true });
            return;
          }
        }
        finishLoad();
      };
      img.addEventListener('load', onLoad, { once: true });
      img.addEventListener(
        'error',
        () => {
          if (settled) return;
          settled = true;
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
