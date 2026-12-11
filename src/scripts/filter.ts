import type { GalleryPayload } from './types';

/** 替换 i18n 模板中的 {变量} */
function format(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => vars[key] ?? `{${key}}`);
}

/** ≥1200 筛选栏默认展开（规范 §十：筛选栏断点） */
const FILTER_EXPAND_QUERY = '(min-width: 1200px)';

/** 初始化标签多选 AND、搜索防抖、排序切换、筛选栏折叠与 hash 状态同步 */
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
  const toggleButton = bar.querySelector<HTMLButtonElement>('[data-filter-toggle]');
  const status = bar.querySelector<HTMLElement>('[data-filter-status]');
  // 空态文案放在 sticky 栏之外：塞进栏内会让吸附条高度随结果跳变
  const empty = document.querySelector<HTMLElement>('[data-filter-empty]');

  const selected = new Set<string>();
  let query = '';
  let sort: 'asc' | 'desc' = 'desc';
  let debounceTimer: number | undefined;

  const isExpanded = (): boolean => bar.dataset.expanded === 'true';

  /** 收起态文案带已选数量（「筛选 (2)」），展开态换成「收起筛选」 */
  const syncToggleLabel = (): void => {
    if (!toggleButton) return;
    const expandLabel = toggleButton.dataset.labelExpand ?? '';
    const collapseLabel = toggleButton.dataset.labelCollapse ?? '';
    toggleButton.textContent = isExpanded()
      ? collapseLabel
      : selected.size
        ? `${expandLabel} (${selected.size})`
        : expandLabel;
  };

  /**
   * 切换筛选栏折叠态。
   * @param next 目标状态
   * @param focusToggle 是否把焦点移回按钮（Esc 收起时焦点可能停在标签上，不回移会丢失位置）
   */
  const setExpanded = (next: boolean, focusToggle = false): void => {
    bar.dataset.expanded = String(next);
    toggleButton?.setAttribute('aria-expanded', String(next));
    syncToggleLabel();
    if (focusToggle) toggleButton?.focus({ preventScroll: true });
  };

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
    // 选中数量变化要即时反映到「筛选 (n)」
    syncToggleLabel();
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
   * @param options.scroll 是否回到页面顶部——**只有用户主动点排序时才为 true**；
   *   初始化读 hash 与 hashchange 只重排，否则深链会把人从锚点位置强行拉回顶部。
   */
  const applySort = (options: { scroll?: boolean } = {}): void => {
    document
      .querySelectorAll<HTMLElement>('[data-groups]')
      .forEach((container) => sortChildren(container, '[data-group]'));
    document
      .querySelectorAll<HTMLElement>('[data-group-grid]')
      .forEach((container) => sortChildren(container, '[data-group-cell]'));
    // 重排后卡片顺序变了：通知分组重算首屏范围（date-group.ts）并重设首批分组（lazy-groups.ts）
    document.dispatchEvent(new CustomEvent('gallery:groups-resorted'));
    if (options.scroll) {
      // 不用 scrollIntoView + smooth：目标会落在筛选栏下方，且布局变化会打断平滑动画导致停在中途
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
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

  /** 应用 hash：只重排不滚顶（深链定位不能被初始化打断，规范 §6.3.7） */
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
      // 用户主动点排序：重排后回顶（唯一允许滚顶的路径）
      applySort({ scroll: true });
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

  toggleButton?.addEventListener('click', () => setExpanded(!isExpanded()));

  // 展开态按 Esc 收起（键盘地图 §9.1：Esc 只关当前最上层，弹窗 / 抽屉打开时让位给它们）
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !isExpanded()) return;
    if (document.body.classList.contains('modal-open')) return;
    if (document.body.classList.contains('drawer-open')) return;
    setExpanded(false, true);
  });

  // 断点默认态：≥1200 展开、<1200 收起；窗口跨断点时回到新断点默认态
  const expandQuery = window.matchMedia(FILTER_EXPAND_QUERY);
  setExpanded(expandQuery.matches);
  expandQuery.addEventListener('change', (event) => setExpanded(event.matches));

  window.addEventListener('hashchange', readHash);
  readHash();
}
