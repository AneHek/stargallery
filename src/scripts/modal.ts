import { formatFullDate } from '../lib/date';
import { bindMediaDoubleClick, exitMediaFullscreen } from './fullscreen';
import { renderInstagramPost } from './instagram-embed';
import type { ClientItem, GalleryPayload, MediaItem } from './types';
import { renderImage, renderVideo, type RenderedVideo } from './video-player';

/** 初始化分类页通用媒体弹窗 */
export function initModal(payload: GalleryPayload): void {
  const modal = document.querySelector<HTMLElement>('[data-modal]');
  if (!modal) return;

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

  let current: ClientItem | undefined;
  let mediaIndex = 0;
  let lastTrigger: HTMLElement | null = null;
  let renderedVideo: RenderedVideo | null = null;

  const setText = (element: HTMLElement | null, value: string): void => {
    if (element) element.textContent = value;
  };

  const destroyVideo = (): void => {
    renderedVideo?.destroy();
    renderedVideo = null;
  };

  const render = (): void => {
    if (!current) return;
    const media = current.media;
    destroyVideo();
    if (refs.empty) refs.empty.hidden = media.length > 0;
    if (!media.length) {
      refs.media?.replaceChildren();
      return;
    }

    mediaIndex = Math.min(mediaIndex, media.length - 1);
    const active: MediaItem = media[mediaIndex];

    if (active.kind === 'video') {
      renderedVideo = renderVideo(
        refs.media,
        active,
        current.title,
        {
          playVideo: payload.i18n.playVideo,
          videoFailed: payload.i18n.videoFailed,
          viewOnProvider: payload.i18n.viewOnProvider,
        },
      );
    } else {
      // 图片字段若是 IG 帖子链接，改渲染官方 embed；仅 1 项时无切换按钮、占满整宽
      const isEmbed = renderInstagramPost(refs.media, active.url, {
        fullWidth: media.length < 2,
        title: current.title,
      });
      if (!isEmbed) renderImage(refs.media, active.url, current.title);
    }

    if (refs.counter) refs.counter.hidden = media.length < 2;
    setText(
      refs.counter,
      payload.i18n.counter
        .replace('{current}', String(mediaIndex + 1))
        .replace('{total}', String(media.length)),
    );
    setText(refs.title, current.title);

    const platform = payload.platformLabels[current.platform] ?? current.platform;
    setText(refs.meta, `${formatFullDate(current.date, payload.locale)} · ${platform}`);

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

    if (refs.prev) refs.prev.hidden = media.length < 2;
    if (refs.next) refs.next.hidden = media.length < 2;
  };

  const open = (item: ClientItem, trigger: HTMLElement): void => {
    current = item;
    mediaIndex = 0;
    lastTrigger = trigger;
    modal.hidden = false;
    document.body.classList.add('modal-open');
    render();
    refs.close?.focus();
  };

  const close = (): void => {
    if (modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove('modal-open');
    exitMediaFullscreen();
    destroyVideo();
    refs.media?.replaceChildren();
    refs.close?.blur();
    lastTrigger?.focus();
    lastTrigger = null;
    current = undefined;
  };

  const switchMedia = (delta: number): void => {
    if (!current) return;
    const total = current.media.length;
    if (total < 2) return;
    mediaIndex = (mediaIndex + delta + total) % total;
    render();
  };

  // 弹窗用 sourceId 定位（四类=blockIndex-sourceIndex，两类=f-index；排序/筛选不改 ID）
  document.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const trigger = target.closest<HTMLElement>('[data-source-id]');
    if (!trigger) return;
    const sourceId = trigger.dataset.sourceId;
    const item = payload.items.find((entry) => entry.sourceId === sourceId);
    if (item) open(item, trigger);
  });

  refs.close?.addEventListener('click', close);
  refs.backdrop?.addEventListener('click', close);
  refs.prev?.addEventListener('click', () => switchMedia(-1));
  refs.next?.addEventListener('click', () => switchMedia(1));

  document.addEventListener('keydown', (event) => {
    if (modal.hidden) return;
    if (event.key === 'Escape') close();
    if (event.key === 'ArrowLeft') switchMedia(-1);
    if (event.key === 'ArrowRight') switchMedia(1);
  });
}
