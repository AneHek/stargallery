import { formatFullDate } from '../lib/date';
import { bindMediaDoubleClick, exitMediaFullscreen } from './fullscreen';
import type { ClientItem, GalleryPayload } from './types';

interface Media {
  kind: 'image' | 'video';
  url: string;
}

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

  // 媒体节点会被复用，双击事件只需在容器上绑定一次
  bindMediaDoubleClick(refs.media);

  let current: ClientItem | undefined;
  let mediaIndex = 0;
  let lastTrigger: HTMLElement | null = null;
  let iframe: HTMLIFrameElement | null = null;

  /** 将条目转换为当前弹窗可浏览的媒体列表 */
  const getMedia = (item: ClientItem): Media[] => {
    if (item.type === 'video') {
      return item.embedUrl ? [{ kind: 'video', url: item.embedUrl }] : [];
    }
    return (item.images ?? []).map((url) => ({ kind: 'image', url }));
  };

  const setText = (element: HTMLElement | null, value: string): void => {
    if (element) element.textContent = value;
  };

  const destroyIframe = (): void => {
    iframe?.remove();
    iframe = null;
  };

  const render = (): void => {
    if (!current) return;
    const media = getMedia(current);

    destroyIframe();
    if (refs.empty) refs.empty.hidden = media.length > 0;
    if (!media.length) {
      refs.media?.replaceChildren();
      return;
    }

    mediaIndex = Math.min(mediaIndex, media.length - 1);
    const active = media[mediaIndex];

    if (active.kind === 'video') {
      const frame = document.createElement('iframe');
      frame.src = active.url;
      frame.title = current.title;
      // fullscreen 权限确保内嵌播放器可自行进入全屏（双击由播放器处理）
      frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      frame.allowFullscreen = true;
      refs.media?.replaceChildren(frame);
      iframe = frame;
    } else {
      // 复用已有 <img> 只更新 src，避免切换媒体时重建节点造成闪烁
      const existing = refs.media?.querySelector('img');
      const img = existing ?? document.createElement('img');
      img.src = active.url;
      img.alt = current.title;
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      if (!existing) refs.media?.replaceChildren(img);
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
    destroyIframe();
    refs.media?.replaceChildren();
    refs.close?.blur();
    lastTrigger?.focus();
    lastTrigger = null;
    current = undefined;
  };

  const switchMedia = (delta: number): void => {
    if (!current) return;
    const total = getMedia(current).length;
    if (total < 2) return;
    mediaIndex = (mediaIndex + delta + total) % total;
    render();
  };

  document.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const trigger = target.closest<HTMLElement>('[data-item-id]');
    if (!trigger) return;
    const item = payload.items.find((entry) => entry.id === trigger.dataset.itemId);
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
