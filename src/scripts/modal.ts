import type { Locale } from '../lib/constants';
import { formatFullDate } from '../lib/date';
import { bindMediaDoubleClick, exitMediaFullscreen } from './fullscreen';
import { isInstagramPost, renderInstagramPost } from './instagram-embed';
import type { ClientItem, GalleryI18n, MediaItem } from './types';
import { renderImage, renderVideo, type RenderedVideo } from './video-player';

/**
 * 通用媒体弹窗的入参。
 * - 分类页（活动 / 杂志 / 路人照 …）：传 `items`，保留 `[data-source-id]` 点击委托；
 * - 作品详情页：不传 `items`（花絮卡由 behind-grid.ts 直接调 `open()`），
 *   海报主图走 `openViewer()`，用同一弹窗壳但隐藏 aside。
 */
export interface ModalPayload {
  locale: Locale;
  i18n: GalleryI18n;
  /** 可选：有则启用 `[data-source-id]` 点击委托（分类页沿用原行为） */
  items?: ClientItem[];
  tagLabels: Record<string, string>;
  platformLabels: Record<string, string>;
}

/** 对外暴露的弹窗 API：作品详情页用它打开花絮来源弹窗与海报查看器 */
export interface ModalApi {
  /** 打开一条来源（花絮卡 / 分类卡片），保留标题、描述、标签与原始来源 */
  open(item: ClientItem, trigger: HTMLElement): void;
  /**
   * 打开「查看器」：只翻传入的这一组媒体，不渲染标题 / 简介 / 标签 / 来源（§6.2.5.7）。
   * @param media 媒体范围（作品详情页传 poster[] 全量，不跨来源）
   * @param startIndex 起始下标
   * @param trigger 触发元素，关闭后归还焦点
   * @param label 查看器无障碍名称（也用作图片 alt）
   */
  openViewer(media: MediaItem[], startIndex: number, trigger: HTMLElement, label: string): void;
  /** 关闭当前弹窗（未打开时静默返回） */
  close(): void;
}

/** 页面未渲染 `Modal.astro` 时的空实现，避免调用方到处判空 */
const NOOP_API: ModalApi = {
  open: () => undefined,
  openViewer: () => undefined,
  close: () => undefined,
};

/** 已初始化的弹窗实例：同一弹窗壳只允许绑定一次（幂等，避免重复 initModal 叠加事件） */
const instances = new WeakMap<HTMLElement, ModalApi>();

/** 弹窗模式：item = 内容弹窗（含 aside），viewer = 纯图查看器（aside 由页面侧 CSS 隐藏） */
type ModalMode = 'item' | 'viewer';

/**
 * 初始化通用媒体弹窗。
 * 媒体渲染（图片 / IG 内嵌 / 视频四级级联）、焦点陷阱、ESC 只关最上层、关闭归还焦点全部沿用原实现。
 */
export function initModal(payload: ModalPayload): ModalApi {
  const modal = document.querySelector<HTMLElement>('[data-modal]');
  if (!modal) return NOOP_API;

  const cached = instances.get(modal);
  if (cached) return cached;

  const refs = {
    backdrop: modal.querySelector<HTMLElement>('[data-modal-backdrop]'),
    close: modal.querySelector<HTMLButtonElement>('[data-modal-close]'),
    counter: modal.querySelector<HTMLElement>('[data-modal-counter]'),
    title: modal.querySelector<HTMLElement>('[data-modal-title]'),
    meta: modal.querySelector<HTMLElement>('[data-modal-meta]'),
    tags: modal.querySelector<HTMLElement>('[data-modal-tags]'),
    description: modal.querySelector<HTMLElement>('[data-modal-description]'),
    source: modal.querySelector<HTMLAnchorElement>('[data-modal-source]'),
    media: modal.querySelector<HTMLElement>('[data-modal-media]'),
    prev: modal.querySelector<HTMLButtonElement>('[data-modal-prev]'),
    next: modal.querySelector<HTMLButtonElement>('[data-modal-next]'),
    empty: modal.querySelector<HTMLElement>('[data-modal-empty]'),
  };

  bindMediaDoubleClick(refs.media);

  let mode: ModalMode = 'item';
  let current: ClientItem | undefined;
  /** viewer 模式的媒体范围与名称（只在传入数组内翻页，不跨来源 / 不跨作品） */
  let viewerMedia: MediaItem[] = [];
  let viewerLabel = '';
  let mediaIndex = 0;
  let lastTrigger: HTMLElement | null = null;
  let renderedVideo: RenderedVideo | null = null;

  /** 当前模式下的媒体列表：item 用条目自身 media，viewer 用传入数组 */
  const activeMedia = (): MediaItem[] =>
    mode === 'viewer' ? viewerMedia : current?.media ?? [];

  /** 当前模式下的媒体标题：item 用条目标题，viewer 用查看器名称（图片 alt / iframe title） */
  const activeTitle = (): string => (mode === 'viewer' ? viewerLabel : current?.title ?? '');

  const setText = (element: HTMLElement | null, value: string): void => {
    if (element) element.textContent = value;
  };

  const destroyVideo = (): void => {
    renderedVideo?.destroy();
    renderedVideo = null;
  };

  /** 预取缓存：URL → 已触发下载的游离 Image（命中即返回；失败时删除以便下次重试） */
  const preloaded = new Map<string, HTMLImageElement>();

  /**
   * 预取单个媒体，只在当前媒体渲染完成后调用（「显示当前 → 预取下一张」）。
   * - 图片：缓存键 = 图片 url；视频：缓存键 = poster（无 poster 则跳过）；
   * - IG 帖子链接不能作为 `<img>` 加载，跳过；
   * - 弹窗已关闭时直接返回：不再新增预取（已发出的请求不 abort）。
   * 加载失败只静默清理缓存，不影响弹窗内正式渲染的失败兜底。
   */
  const preload = (item: MediaItem | undefined): void => {
    if (!item || modal.hidden) return;
    const url = item.kind === 'video' ? item.poster : item.url;
    if (!url || isInstagramPost(url)) return;
    if (preloaded.has(url)) return;

    const image = new Image();
    // 静默失败：从缓存删除，下次切换到相邻位时还能重新尝试
    image.addEventListener('error', () => preloaded.delete(url), { once: true });
    preloaded.set(url, image);
    image.src = url;
  };

  /** 按当前模式渲染媒体与（item 模式下的）aside 内容 */
  const render = (): void => {
    const media = activeMedia();
    const title = activeTitle();
    destroyVideo();
    if (refs.empty) refs.empty.hidden = media.length > 0;

    if (!media.length) {
      refs.media?.replaceChildren();
      return;
    }

    mediaIndex = Math.min(Math.max(mediaIndex, 0), media.length - 1);
    const active: MediaItem = media[mediaIndex];

    if (active.kind === 'video') {
      renderedVideo = renderVideo(refs.media, active, title, {
        playVideo: payload.i18n.playVideo,
        videoFailed: payload.i18n.videoFailed,
        viewOnProvider: payload.i18n.viewOnProvider,
      });
    } else {
      // 图片字段若是 IG 帖子链接，改渲染官方 embed；仅 1 项时无切换按钮、占满整宽
      const isEmbed = renderInstagramPost(refs.media, active.url, {
        fullWidth: media.length < 2,
        title,
        viewSourceLabel: payload.i18n.viewSource,
      });
      // 查看器「复用同一 <img> 只换 src」：renderImage 会复用容器内已有 img 节点
      if (!isEmbed) renderImage(refs.media, active.url, title);
    }

    if (refs.counter) {
      refs.counter.hidden = media.length < 2;
      setText(
        refs.counter,
        payload.i18n.counter
          .replace('{current}', String(mediaIndex + 1))
          .replace('{total}', String(media.length)),
      );
    }

    // 查看器不渲染标题 / 简介 / 标签 / 来源：aside 内容保持不动，由页面侧 `.is-viewer` CSS 隐藏
    if (mode === 'item' && current) {
      setText(refs.title, current.title);

      const platform = payload.platformLabels[current.platform] ?? current.platform;
      // 花絮来源可能无日期（兜底来源）：只显示平台，避免出现「 · 平台」
      setText(
        refs.meta,
        current.date ? `${formatFullDate(current.date, payload.locale)} · ${platform}` : platform,
      );

      if (refs.tags) {
        const tags = current.tags.map((slug) => {
          const tag = document.createElement('span');
          tag.className = 'modal__tag';
          tag.textContent = payload.tagLabels[slug] ?? slug;
          return tag;
        });
        refs.tags.replaceChildren(...tags);
      }

      if (refs.description) {
        refs.description.hidden = !current.description;
        setText(refs.description, current.description ?? '');
      }

      if (refs.source) {
        refs.source.hidden = !current.sourceUrl;
        refs.source.textContent = payload.i18n.viewSource;
        if (current.sourceUrl) refs.source.href = current.sourceUrl;
      }
    }

    if (refs.prev) refs.prev.hidden = media.length < 2;
    if (refs.next) refs.next.hidden = media.length < 2;

    // 当前媒体渲染完成后立刻预取下一张（不循环：末张不预取首张）。
    // 切换到下一张会再次 render()，于是「切到第 N 张 → 预取第 N+1 张」自然接续。
    preload(media[mediaIndex + 1]);
  };

  const show = (trigger: HTMLElement): void => {
    lastTrigger = trigger;
    modal.hidden = false;
    document.body.classList.add('modal-open');
    render();
    // v3.2：不考虑无障碍，不再做焦点移入

  };

  const open = (item: ClientItem, trigger: HTMLElement): void => {
    mode = 'item';
    current = item;
    viewerMedia = [];
    viewerLabel = '';
    mediaIndex = 0;
    // 内容弹窗保留 aside，并让 dialog 恢复「媒体 + 描述」两栏
    modal.classList.remove('is-viewer');
    show(trigger);
  };

  const openViewer = (
    media: MediaItem[],
    startIndex: number,
    trigger: HTMLElement,
    label: string,
  ): void => {
    if (!media.length) return;
    mode = 'viewer';
    current = undefined;
    viewerMedia = media;
    viewerLabel = label;
    mediaIndex = startIndex;
    // 查看器隐藏 aside，只留媒体；label 仅用于日志排查
    modal.classList.add('is-viewer');
    show(trigger);
  };

  const close = (): void => {
    if (modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove('modal-open');
    exitMediaFullscreen();
    destroyVideo();
    refs.media?.replaceChildren();
    refs.close?.blur();
    lastTrigger = null;
    current = undefined;
    viewerMedia = [];
  };

  /**
   * ESC 行为：媒体处于全屏时先退全屏，再按一次才关闭弹窗（规范 §9.2）
   */
  const handleEscape = (): void => {
    if (document.fullscreenElement) {
      exitMediaFullscreen();
      return;
    }
    close();
  };

  // v3.2：不再有焦点陷阱，ESC 由文档级 keydown 处理
  document.addEventListener('keydown', (event) => {
    if (modal.hidden) return;
    if (event.key === 'Escape') handleEscape();
  });

  const switchMedia = (delta: number): void => {
    const total = activeMedia().length;
    if (total < 2) return;
    mediaIndex = (mediaIndex + delta + total) % total;
    render();
  };

  /** F 键全屏（查看器增强项）：与双击一致，对当前媒体节点进出全屏 */
  const toggleFullscreen = (): void => {
    if (document.fullscreenElement) {
      exitMediaFullscreen();
      return;
    }
    const target = refs.media?.querySelector<HTMLElement>('img, iframe');
    // 不支持 Fullscreen API 时静默降级（与双击全屏一致）
    if (!target?.requestFullscreen) return;
    void target.requestFullscreen().catch(() => undefined);
  };

  // 只有调用方提供 items 时才启用来源委托（分类页行为不变；作品详情页禁用，避免无谓监听）
  if (payload.items) {
    const items = payload.items;
    // 弹窗用 sourceId 定位（四类=blockIndex-sourceIndex，两类=f-index；排序/筛选不改 ID）
    document.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      const trigger = target.closest<HTMLElement>('[data-source-id]');
      if (!trigger) return;
      const sourceId = trigger.dataset.sourceId;
      const item = items.find((entry) => entry.sourceId === sourceId);
      if (item) open(item, trigger);
    });
  }

  refs.close?.addEventListener('click', close);
  refs.backdrop?.addEventListener('click', close);
  refs.prev?.addEventListener('click', () => switchMedia(-1));
  refs.next?.addEventListener('click', () => switchMedia(1));

  document.addEventListener('keydown', (event) => {
    if (modal.hidden) return;
    // 左右方向键切媒体：在焦点陷阱激活期间依然生效（陷阱只接管 Tab 与 ESC）
    if (event.key === 'ArrowLeft') switchMedia(-1);
    if (event.key === 'ArrowRight') switchMedia(1);
    if (event.key === 'f' || event.key === 'F') toggleFullscreen();
  });

  const api: ModalApi = { open, openViewer, close };
  instances.set(modal, api);
  return api;
}
