import { formatFullDate } from '../lib/date';
import { bindMediaDoubleClick, exitMediaFullscreen } from './fullscreen';
import { renderInstagramPost } from './instagram-embed';
import type { MediaItem, WorksPayload } from './types';
import { renderImage, renderVideo, type RenderedVideo } from './video-player';

interface TabGroup {
  key: string;
  label: string;
  /** 海报为图片字符串，花絮为图片/视频混排 */
  media: MediaItem[];
}

/** 初始化作品详情弹窗：海报 / 花絮分页（花絮支持视频混排） */
export function initWorksModal(payload: WorksPayload): void {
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
    tabs: modal.querySelector<HTMLElement>('[data-modal-tabs]'),
    empty: modal.querySelector<HTMLElement>('[data-modal-empty]'),
  };

  bindMediaDoubleClick(refs.media);

  let currentIndex: number | undefined;
  let activeTab = 'poster';
  let mediaIndex = 0;
  let lastTrigger: HTMLElement | null = null;
  let renderedVideo: RenderedVideo | null = null;

  /**
   * 根据作品数据构建分页：
   * - 海报有内容 → 生成海报 tab
   * - 花絮有内容 → 生成花絮 tab
   * - 两者皆空 → 用 cover 作为海报 tab 兜底（综艺封面仍是可见内容）
   */
  const getTabs = (index: number): TabGroup[] => {
    const item = payload.items.find((entry) => entry.index === index);
    if (!item) return [];
    const toMedia = (entries: (string | MediaItem)[]): MediaItem[] =>
      entries.map((entry) =>
        typeof entry === 'string'
          ? { kind: 'image', url: entry }
          : entry,
      );
    const posterMedia = toMedia(item.poster);
    const behindMedia = toMedia(item.behindScenes);
    const tabs: TabGroup[] = [];
    if (posterMedia.length) {
      tabs.push({ key: 'poster', label: payload.i18n.poster, media: posterMedia });
    }
    if (behindMedia.length) {
      tabs.push({
        key: 'behind-scenes',
        label: payload.i18n.behindScenes,
        media: behindMedia,
      });
    }
    if (!tabs.length && item.cover) {
      tabs.push({
        key: 'poster',
        label: payload.i18n.poster,
        media: [{ kind: 'image', url: item.cover }],
      });
    }
    return tabs;
  };

  const setText = (element: HTMLElement | null, value: string): void => {
    if (element) element.textContent = value;
  };

  const destroyVideo = (): void => {
    renderedVideo?.destroy();
    renderedVideo = null;
  };

  const renderTabs = (tabs: TabGroup[]): void => {
    if (!refs.tabs) return;
    refs.tabs.hidden = tabs.length < 2;
    const buttons = tabs.map((tab) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'modal__tab';
      button.dataset.tabKey = tab.key;
      button.textContent = tab.label;
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-selected', tab.key === activeTab ? 'true' : 'false');
      return button;
    });
    refs.tabs.replaceChildren(...buttons);
  };

  const render = (): void => {
    if (currentIndex === undefined) return;
    const item = payload.items.find((entry) => entry.index === currentIndex);
    const tabs = getTabs(currentIndex);
    if (!item || !tabs.length) return;

    destroyVideo();
    renderTabs(tabs);
    const active = tabs.find((tab) => tab.key === activeTab) ?? tabs[0];
    activeTab = active.key;
    mediaIndex = Math.min(mediaIndex, active.media.length - 1);

    const current = active.media[mediaIndex];
    if (current?.kind === 'video') {
      renderedVideo = renderVideo(refs.media, current, item.title, {
        playVideo: payload.i18n.playVideo,
        videoFailed: payload.i18n.videoFailed,
        viewOnProvider: payload.i18n.viewOnProvider,
      });
    } else if (current) {
      // 图片字段若是 IG 帖子链接，改渲染官方 embed；仅 1 张时无切换按钮、占满整宽
      const isEmbed = renderInstagramPost(refs.media, current.url, {
        fullWidth: active.media.length < 2,
        title: item.title,
      });
      if (!isEmbed) renderImage(refs.media, current.url, item.title);
    }

    if (refs.empty) refs.empty.hidden = true;
    if (refs.counter) refs.counter.hidden = active.media.length < 2;
    setText(
      refs.counter,
      payload.i18n.counter
        .replace('{current}', String(mediaIndex + 1))
        .replace('{total}', String(active.media.length)),
    );
    setText(refs.title, item.title);

    const date = formatFullDate(item.date, payload.locale);
    setText(refs.meta, [item.roleName, date].filter(Boolean).join(' · '));

    if (refs.tags) {
      const tags = item.tags.map((slug) => {
        const tag = document.createElement('span');
        tag.className = 'modal__tag';
        tag.textContent = slug;
        return tag;
      });
      refs.tags.replaceChildren(...tags);
    }

    if (refs.description) {
      refs.description.hidden = !item.description;
      setText(refs.description, item.description ?? '');
    }
    if (refs.source) {
      refs.source.hidden = !item.sourceUrl;
      refs.source.textContent = payload.i18n.viewSource;
      if (item.sourceUrl) refs.source.href = item.sourceUrl;
    }
    if (refs.prev) refs.prev.hidden = active.media.length < 2;
    if (refs.next) refs.next.hidden = active.media.length < 2;
  };

  const open = (index: number, trigger: HTMLElement): void => {
    currentIndex = index;
    activeTab = 'poster';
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
    if (refs.tabs) refs.tabs.replaceChildren();
    refs.close?.blur();
    lastTrigger?.focus();
    lastTrigger = null;
    currentIndex = undefined;
  };

  const switchMedia = (delta: number): void => {
    if (currentIndex === undefined) return;
    const active = getTabs(currentIndex).find((tab) => tab.key === activeTab);
    if (!active || active.media.length < 2) return;
    mediaIndex = (mediaIndex + delta + active.media.length) % active.media.length;
    render();
  };

  // 以 index 定位（作品去 id 后按数组下标）
  document.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const trigger = target.closest<HTMLElement>('[data-works-index]');
    if (trigger?.dataset.worksIndex !== undefined) {
      open(Number(trigger.dataset.worksIndex), trigger);
    }
  });

  refs.tabs?.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const button = target.closest<HTMLButtonElement>('[data-tab-key]');
    if (!button?.dataset.tabKey) return;
    activeTab = button.dataset.tabKey;
    mediaIndex = 0;
    render();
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
