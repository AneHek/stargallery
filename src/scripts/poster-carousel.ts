/**
 * 作品详情页海报轮播（规范 §6.2.4 / §6.2.5.4）。
 *
 * 约定：
 * - **不自动播放**：阅读场景下自动换图只会分心，也省掉暂停控件的无障碍负担；
 * - 主图切图复用同一 `<img>` 只换 `src`（不重播淡入，避免白闪）；
 * - 缩略条每项是 `<button>`，可 Tab 进入；当前项加 `is-active` 类；
 * - 键盘：轮播容器 `tabindex="0"`，聚焦时 ←/→ 切图（缩略条内按键同样冒泡到容器）；
 * - 单张海报：隐藏箭头 / 计数 / 缩略条，主图仍可点击放大；
 * - 预取流水线：每次渲染完当前张，立刻预取 `index + 1`（到末张为止，不回头预取首张）。
 */
import type { ModalApi } from './modal';
import type { MediaItem } from './types';
import { createLightbox } from './lightbox';

export interface PosterCarouselOptions {
  /** 通用弹窗 API：主图点击 → 查看器 */
  api: ModalApi;
  /** 海报全量（与 SSR 渲染的 `posters` 一致），查看器只在数组内翻页 */
  media: MediaItem[];
  /** 作品名：主图 alt 用（按钮已具名，这里补内容描述） */
  title: string;
  /** 查看器无障碍名称 */
  viewerLabel: string;
}

/** 初始化海报轮播与「点击主图打开查看器」 */
export function initPosterCarousel(options: PosterCarouselOptions): void {
  const root = document.querySelector<HTMLElement>('[data-poster-carousel]');
  if (!root) return;
  // 幂等：重复初始化不重复绑定
  if (root.dataset.posterBound === '1') return;
  root.dataset.posterBound = '1';

  const { media } = options;
  const main = root.querySelector<HTMLImageElement>('[data-poster-main]');
  const zoom = root.querySelector<HTMLElement>('[data-poster-zoom]');
  const counter = root.querySelector<HTMLElement>('[data-poster-counter]');
  const prev = root.querySelector<HTMLButtonElement>('[data-poster-prev]');
  const next = root.querySelector<HTMLButtonElement>('[data-poster-next]');
  const thumbs = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-poster-thumb]'));

  // 空态（综艺且无封面）：没有主图，只留占位块，无需任何交互
  if (!media.length || !main) return;

  const isSingle = media.length < 2;
  /** 计数文案模板来自 SSR 的 data-counter-template（脚本内不硬编码「/」以外的文案） */
  const counterTemplate = root.dataset.counterTemplate ?? '';
  const fallback = main.dataset.fallback ?? '';
  let index = 0;

  /** 主图失败兜底：只换一次，避免占位图自身再失败造成死循环 */
  main.addEventListener('error', () => {
    if (!fallback || main.dataset.fallbackApplied === '1') return;
    main.dataset.fallbackApplied = '1';
    main.src = fallback;
  });

  /**
   * 预取缓存：同一 URL 只建一个 Image，命中即跳过 —— 来回切图不会重复发请求。
   * 用 Map 而不是数组：查重是 O(1)，也让「命中即跳过」的语义显式可见。
   */
  const preloaded = new Map<string, HTMLImageElement>();

  /** 把第 target 张缩略图从占位 SVG 提前换成真实图（全局懒加载已接管时这里只是更早一步） */
  const promoteThumb = (target: number): void => {
    const thumbImg = thumbs[target]?.querySelector('img');
    if (!thumbImg) return;
    const pending = thumbImg.dataset.src;
    if (!pending || pending !== media[target]?.url) return;
    // 与全局懒加载同一套约定：load 后移除 data-src 并标 loaded，避免占位图闪一下白
    thumbImg.addEventListener(
      'load',
      () => {
        thumbImg.classList.add('loaded');
        thumbImg.removeAttribute('data-src');
      },
      { once: true },
    );
    thumbImg.src = pending;
  };

  /** 静默预取第 target 张：失败不抛错、不影响当前张 */
  const preload = (target: number): void => {
    const item = media[target];
    if (!item?.url) return;
    if (!preloaded.has(item.url)) {
      const probe = new Image();
      probe.decoding = 'async';
      probe.referrerPolicy = 'no-referrer';
      probe.onerror = () => {
        // 静默：预取失败只是「没那么快」，切过去时主图会自己再请求并走兜底
        preloaded.delete(item.url);
      };
      probe.src = item.url;
      preloaded.set(item.url, probe);
    }
    promoteThumb(target);
  };

  /** 只预取下一张；末张不再循环回首张，避免无意义请求 */
  const preloadNeighbor = (): void => {
    if (index + 1 < media.length) preload(index + 1);
  };

  /** 渲染第 index 张：换主图 / 计数 / 选中态，末尾立刻接预取流水线 */
  const render = (scrollThumb: boolean): void => {
    const active = media[index];
    // 切换时清掉失败标记，否则上一张的占位图会粘住后续切图
    delete main.dataset.fallbackApplied;
    if (active && main.getAttribute('src') !== active.url) {
      main.src = active.url;
      main.alt = options.title;
    }

    if (counter && !isSingle) {
      counter.textContent = counterTemplate
        .replace('{current}', String(index + 1))
        .replace('{total}', String(media.length));
    }

    thumbs.forEach((thumb, thumbIndex) => {
      const isCurrent = thumbIndex === index;
      thumb.classList.toggle('is-current', isCurrent);
    });

    // 只横向贴近即可：block:'nearest' 防止把整页顶到轮播位置
    if (scrollThumb) thumbs[index]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });

    // 流水线触发点：当前张渲染完成 → 立刻预取下一张（首屏 1 就绪后预取 2，切到 2 再预取 3）
    preloadNeighbor();
  };

  /** 循环切图：末张 → 首张，首张 → 末张 */
  const go = (delta: number): void => {
    if (isSingle) return;
    index = (index + delta + media.length) % media.length;
    render(true);
  };

  prev?.addEventListener('click', () => go(-1));
  next?.addEventListener('click', () => go(1));

  thumbs.forEach((thumb, thumbIndex) => {
    thumb.addEventListener('click', () => {
      index = thumbIndex;
      render(true);
    });
  });

  // ── 缩略条按住拖拽横滚（鼠标；触屏保留原生滑动）────────────────────────
  // 27 张缩略图必然溢出容器，但浏览器默认会把 <img> 拖成幽灵图，必须：
  //   ① 图片 draggable="false" + CSS -webkit-user-drag:none（模板侧已加）
  //   ② 按下后接管 pointermove，用 scrollLeft 跟手
  //   ③ 位移 >6px 时吞掉随后的 click，避免拖完误切海报
  const thumbsBar = root.querySelector<HTMLElement>('[data-poster-thumbs]');
  if (thumbsBar) {
    // 提升为非空别名：下方 onMove 函数声明在闭包里使用时不会被 TS 判空
    const bar: HTMLElement = thumbsBar;
    const finePointer = window.matchMedia('(pointer: fine)').matches;
    let dragging = false;
    let pointerId = -1;
    let startX = 0;
    let startScroll = 0;
    let moved = 0;
    let suppressClick = false;

    const stopDrag = (): void => {
      if (!dragging) return;
      dragging = false;
      pointerId = -1;
      thumbsBar.classList.remove('is-dragging');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', stopDrag);
      window.removeEventListener('pointercancel', stopDrag);
      if (moved > 6) {
        suppressClick = true;
        // click 在 pointerup 之后独立派发，给 300ms 窗口才能可靠吞掉
        window.setTimeout(() => {
          suppressClick = false;
        }, 300);
      }
    };

    function onMove(event: PointerEvent): void {
      if (!dragging || event.pointerId !== pointerId) return;
      const dx = event.clientX - startX;
      moved = Math.max(moved, Math.abs(dx));
      bar.scrollLeft = startScroll - dx;
    }

    thumbsBar.addEventListener('pointerdown', (event) => {
      if (!finePointer || event.button !== 0) return;
      dragging = true;
      pointerId = event.pointerId;
      startX = event.clientX;
      startScroll = thumbsBar.scrollLeft;
      moved = 0;
      suppressClick = false;
      thumbsBar.classList.add('is-dragging');
      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('pointerup', stopDrag);
      window.addEventListener('pointercancel', stopDrag);
    });

    // 无条件禁止原生 dragstart：缩略图不参与原生拖放，跳转/切换都走 click
    thumbsBar.addEventListener('dragstart', (event) => event.preventDefault(), true);

    // 拖拽结束后吞掉一次 click（捕获阶段拦截，避免误切海报）
    thumbsBar.addEventListener(
      'click',
      (event) => {
        if (!suppressClick) return;
        suppressClick = false;
        event.preventDefault();
        event.stopPropagation();
      },
      true,
    );
  }

  // 容器聚焦时 ←/→ 切图；缩略条内按键会冒泡到这里，同样生效
  root.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    go(event.key === 'ArrowLeft' ? -1 : 1);
  });

  // 查看器：点击主图打开（关闭后焦点由弹窗归还到主图按钮）
  if (zoom) {
    const lightbox = createLightbox({
      api: options.api,
      media,
      label: options.viewerLabel,
      getIndex: () => index,
    });
    zoom.addEventListener('click', () => lightbox.open(zoom));
  }

  // 初始态：SSR 已渲染第一张，这里只补齐计数 / 选中态（不滚动缩略条，避免首屏跳动），
  // render 末尾会把第二张预取起来，用户真正切图时已是缓存命中
  render(false);
}
