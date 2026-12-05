import type { GalleryPayload } from './types';

/** 替换 i18n 模板中的 {变量} */
function format(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => vars[key] ?? `{${key}}`);
}

/** 初始化标签多选 AND、搜索防抖与 hash 状态同步 */
export function initFilter(payload: GalleryPayload): void {
  const bar = document.querySelector<HTMLElement>('[data-filter-bar]');
  if (!bar) return;

  const cards = Array.from(document.querySelectorAll<HTMLElement>('[data-item-id]'));
  const groups = Array.from(document.querySelectorAll<HTMLElement>('[data-group]'));
  const tagButtons = Array.from(
    bar.querySelectorAll<HTMLButtonElement>('[data-tag]'),
  );
  const searchInput = bar.querySelector<HTMLInputElement>('[data-search-input]');
  const clearButton = bar.querySelector<HTMLButtonElement>('[data-filter-clear]');
  const status = bar.querySelector<HTMLElement>('[data-filter-status]');
  const empty = bar.querySelector<HTMLElement>('[data-filter-empty]');

  const selected = new Set<string>();
  let query = '';
  let debounceTimer: number | undefined;

  const syncButtons = (): void => {
    tagButtons.forEach((button) => {
      const slug = button.dataset.tag ?? '';
      const active = selected.has(slug);
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  };

  const apply = (): void => {
    let shown = 0;
    const normalizedQuery = query.trim().toLocaleLowerCase();

    // 筛选生效时取消「单行」限制，避免首行被筛掉后出现空位
    const filtering = selected.size > 0 || normalizedQuery.length > 0;
    document.body.classList.toggle('is-filtering', filtering);

    cards.forEach((card) => {
      const itemTags = (card.dataset.tags ?? '').split(',').filter(Boolean);
      const tagMatched = Array.from(selected).every((slug) => itemTags.includes(slug));
      const searchMatched =
        !normalizedQuery ||
        (card.dataset.search ?? '').toLocaleLowerCase().includes(normalizedQuery);
      const visible = tagMatched && searchMatched;
      card.hidden = !visible;
      if (visible) shown += 1;
    });

    groups.forEach((group) => {
      const hasVisibleCard = Array.from(
        group.querySelectorAll<HTMLElement>('[data-item-id]'),
      ).some((card) => !card.hidden);
      group.hidden = !hasVisibleCard;
    });

    if (status) {
      status.textContent = format(payload.i18n.resultCount, {
        total: String(cards.length),
        shown: String(shown),
      });
    }
    if (empty) empty.hidden = shown > 0;
    if (clearButton) clearButton.disabled = selected.size === 0 && !query;
  };

  const writeHash = (): void => {
    const parts: string[] = [];
    if (selected.size) {
      parts.push(`tags=${Array.from(selected).map(encodeURIComponent).join(',')}`);
    }
    if (query) parts.push(`q=${encodeURIComponent(query)}`);
    const hash = parts.length ? `#${parts.join('&')}` : '';
    history.replaceState(null, '', `${location.pathname}${location.search}${hash}`);
  };

  const readHash = (): void => {
    const raw = location.hash.replace(/^#/, '');
    const params = new URLSearchParams(raw);
    selected.clear();
    (params.get('tags') ?? '')
      .split(',')
      .filter(Boolean)
      .forEach((slug) => selected.add(slug));
    query = params.get('q') ?? '';
    if (searchInput) searchInput.value = query;
    syncButtons();
    apply();
  };

  tagButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const slug = button.dataset.tag;
      if (!slug) return;
      if (selected.has(slug)) selected.delete(slug);
      else selected.add(slug);
      syncButtons();
      writeHash();
      apply();
    });
  });

  searchInput?.addEventListener('input', () => {
    window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => {
      query = searchInput.value;
      writeHash();
      apply();
    }, 300);
  });

  clearButton?.addEventListener('click', () => {
    selected.clear();
    query = '';
    if (searchInput) searchInput.value = '';
    syncButtons();
    writeHash();
    apply();
  });

  window.addEventListener('hashchange', readHash);
  readHash();
}
