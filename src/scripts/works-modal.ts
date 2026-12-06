import { formatFullDate } from '../lib/date';
import { bindMediaDoubleClick, exitMediaFullscreen } from './fullscreen';
import type { WorksPayload } from './types';

interface TabGroup {
  key: string;
  label: string;
  images: string[];
}

/** 初始化作品详情弹窗：海报 / 花絮分页 */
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

  // 媒体节点会被复用，双击事件只需在容器上绑定一次
  bindMediaDoubleClick(refs.media);

  let currentId: string | undefined;
  let activeTab = 'poster';
  let mediaIndex = 0;
  let lastTrigger: HTMLElement | null = null;

  /** 根据作品数据构建分页，花絮为空时不生成对应 tab */
  const getTabs = (itemId: string): TabGroup[] => {
    const item = payload.items.find((entry) => entry.id === itemId);
    if (!item) return [];
    const tabs: TabGroup[] = [
      { key: 'poster', label: payload.i18n.poster, images: item.poster },
    ];
    if (item.behindScenes.length) {
      tabs.push({
        key: 'behind-scenes',
        label: payload.i18n.behindScenes,
        images: item.behindScenes,
      });
    }
    return tabs;
  };

  const setText = (element: HTMLElement | null, value: string): void => {
    if (element) element.textContent = value;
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
    if (!currentId) return;
    const item = payload.items.find((entry) => entry.id === currentId);
    const tabs = getTabs(currentId);
    if (!item || !tabs.length) return;

    renderTabs(tabs);
    const active = tabs.find((tab) => tab.key === activeTab) ?? tabs[0];
    activeTab = active.key;
    mediaIndex = Math.min(mediaIndex, active.images.length - 1);

    // 复用已有 <img> 只更新 src，避免切换分页 / 图片时重建节点造成闪烁
    const existing = refs.media?.querySelector('img');
    const img = existing ?? document.createElement('img');
    img.src = active.images[mediaIndex];
    img.alt = item.title;
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    if (!existing) refs.media?.replaceChildren(img);

    if (refs.empty) refs.empty.hidden = true;
    if (refs.counter) refs.counter.hidden = active.images.length < 2;
    setText(
      refs.counter,
      payload.i18n.counter
        .replace('{current}', String(mediaIndex + 1))
        .replace('{total}', String(active.images.length)),
    );
    setText(refs.title, item.title);

    const date = formatFullDate(item.date, payload.locale);
    // v4.0：角色名直接展示，不拼接「饰演 / 扮演」前缀
    setText(refs.meta, [item.roleName, date].filter(Boolean).join(' · '));

    if (refs.tags) refs.tags.replaceChildren();
    // 作品条目携带描述与原始链接时才填充右侧信息栏，避免未配置时显示空占位
    if (refs.description) {
      refs.description.hidden = !item.description;
      setText(refs.description, item.description ?? '');
    }
    if (refs.source) {
      refs.source.hidden = !item.sourceUrl;
      refs.source.textContent = payload.i18n.viewSource;
      if (item.sourceUrl) refs.source.href = item.sourceUrl;
    }
    if (refs.prev) refs.prev.hidden = active.images.length < 2;
    if (refs.next) refs.next.hidden = active.images.length < 2;
  };

  const open = (itemId: string, trigger: HTMLElement): void => {
    currentId = itemId;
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
    refs.media?.replaceChildren();
    if (refs.tabs) refs.tabs.replaceChildren();
    refs.close?.blur();
    lastTrigger?.focus();
    lastTrigger = null;
    currentId = undefined;
  };

  const switchMedia = (delta: number): void => {
    if (!currentId) return;
    const active = getTabs(currentId).find((tab) => tab.key === activeTab);
    if (!active || active.images.length < 2) return;
    mediaIndex = (mediaIndex + delta + active.images.length) % active.images.length;
    render();
  };

  document.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const trigger = target.closest<HTMLElement>('[data-works-id]');
    if (trigger?.dataset.worksId) open(trigger.dataset.worksId, trigger);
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
