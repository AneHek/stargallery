import type { GalleryPayload } from './types';

/** 替换 i18n 模板中的 {变量} */
function format(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => vars[key] ?? `{${key}}`);
}

/** 初始化标签多选 AND、搜索防抖、排序切换与 hash 状态同步 */
export function initFilter(payload: GalleryPayload): void {
  const bar = document.querySelector<HTMLElement>('[data-filter-bar]');
  if (!bar) return;

  // 展示单元取「卡片外层」：只有外层负责显隐（内层按钮隐藏会留下空格子）；
  // 注意 [data-source-id] 内外两层都有，直接用会重复计数并因外层缺 tags 数据把整页隐藏
  const cards = Array.from(document.querySelectorAll<HTMLElement>('[data-group-cell]'));
  const groups = Array.from(document.querySelectorAll<HTMLElement>('[data-group]'));
  const sortButtons = Array.from(
    bar.querySelectorAll<HTMLButtonElement>('[data-sort]'),
  );
  const tagButtons = Array.from(
    bar.querySelectorAll<HTMLButtonElement>('[data-tag]'),
  );
  const searchInput = bar.querySelector<HTMLInputElement>('[data-search-input]');
  const clearButton = bar.querySelector<HTMLButtonElement>('[data-filter-clear]');
  const status = bar.querySelector<HTMLElement>('[data-filter-status]');
  const empty = bar.querySelector<HTMLElement>('[data-filter-empty]');

  const selected = new Set<string>();
  let query = '';
  let sort: 'asc' | 'desc' = 'desc';
  let debounceTimer: number | undefined;

  const syncSortButtons = (): void => {
    sortButtons.forEach((button) => {
      const active = button.dataset.sort === sort;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  };

  const syncButtons = (): void => {
    tagButtons.forEach((button) => {
      const slug = button.dataset.tag ?? '';
      const active = selected.has(slug);
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  };

  /**
   * 按排序键重排容器内的直属展示单元。
   * 相同日期用原始位置兜底保持稳定，避免每次切换都打乱同日卡片。
   */
  const sortChildren = (container: HTMLElement, selector: string): void => {
    const nodes = Array.from(
      container.querySelectorAll<HTMLElement>(`:scope > ${selector}`),
    );
    if (nodes.length < 2) return;
    nodes
      .map((node, index) => ({ node, index }))
      .sort((a, b) => {
        const ka = a.node.dataset.sortKey ?? '';
        const kb = b.node.dataset.sortKey ?? '';
        return (
          (sort === 'desc' ? kb.localeCompare(ka) : ka.localeCompare(kb)) ||
          a.index - b.index
        );
      })
      .forEach(({ node }) => container.append(node));
  };

  /**
   * 排序只改展示顺序：四类排分组卡片本身，两类排扁平卡片；弹窗仍用 sourceId 定位。
   * 旧实现只重排分组内部来源，区块日期与分组顺序都不变，视觉上完全没效果。
   */
  const applySort = (): void => {
    document
      .querySelectorAll<HTMLElement>('[data-groups]')
      .forEach((container) => sortChildren(container, '[data-group]'));
    document
      .querySelectorAll<HTMLElement>('[data-group-grid]')
      .forEach((container) => sortChildren(container, '[data-group-cell]'));
    // 四类分组可能被懒加载隐藏：通知页面级加载器按新顺序重设首批可见分组
    document.dispatchEvent(new CustomEvent('gallery:groups-resorted'));
    // 排序切换后回到第 1 批，并直接回到页面顶部（含筛选栏）。
    // 不用 scrollIntoView + smooth：目标会落在筛选栏下方，且布局变化会打断平滑动画导致停在中途。
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const apply = (): void => {
    let shown = 0;
    const normalizedQuery = query.trim().toLocaleLowerCase();

    // 筛选生效时取消「单行」限制，并一次性展示全部匹配项（跳过分片）
    const filtering = selected.size > 0 || normalizedQuery.length > 0;
    document.body.classList.toggle('is-filtering', filtering);

    cards.forEach((cell) => {
      // 标签 / 搜索文本挂在内层卡片按钮上
      const source = cell.querySelector<HTMLElement>('[data-tags]') ?? cell;
      const itemTags = (source.dataset.tags ?? '').split(',').filter(Boolean);
      const tagMatched = Array.from(selected).every((slug) => itemTags.includes(slug));
      const searchMatched =
        !normalizedQuery ||
        (source.dataset.search ?? '').toLocaleLowerCase().includes(normalizedQuery);
      const visible = tagMatched && searchMatched;
      cell.hidden = !visible;
      if (visible) shown += 1;
    });

    groups.forEach((group) => {
      const hasVisibleCard = Array.from(
        group.querySelectorAll<HTMLElement>('[data-group-cell]'),
      ).some((cell) => !cell.hidden);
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
    if (sort !== 'desc') parts.push('sort=asc');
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
    sort = params.get('sort') === 'asc' ? 'asc' : 'desc';
    if (searchInput) searchInput.value = query;
    syncButtons();
    syncSortButtons();
    applySort();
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

  sortButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const next = button.dataset.sort === 'asc' ? 'asc' : 'desc';
      if (next === sort) return;
      sort = next;
      syncSortButtons();
      writeHash();
      applySort();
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
