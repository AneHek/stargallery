import { createFocusTrap } from './focus-trap';

/**
 * 初始化左侧抽屉导航
 * 打开：Header 三横线按钮；关闭：遮罩 / 关闭按钮 / ESC / 点击导航链接
 * 打开期间锁定 body 滚动，并把焦点限制在抽屉面板内（复用 focus-trap.ts），关闭后焦点归还三横线
 */
export function initDrawerNav(): void {
  const drawerNode = document.querySelector<HTMLElement>('[data-drawer]');
  const triggerNode = document.querySelector<HTMLButtonElement>('[data-drawer-open]');
  if (!drawerNode || !triggerNode) return;
  // 提升为非空别名：下面的函数声明在闭包里使用时不会被 TS 判空
  const drawer: HTMLElement = drawerNode;
  const trigger: HTMLButtonElement = triggerNode;
  // 幂等保护：避免重复初始化造成双绑定
  if (drawer.dataset.drawerBound === '1') return;
  drawer.dataset.drawerBound = '1';

  const panel = drawer.querySelector<HTMLElement>('[data-drawer-panel]');
  const overlay = drawer.querySelector<HTMLElement>('[data-drawer-overlay]');
  const closeButton = drawer.querySelector<HTMLButtonElement>('[data-drawer-close]');
  if (!panel) return;

  /** 抽屉是否处于打开态 */
  const isOpen = (): boolean => drawer.classList.contains('is-open');

  /**
   * 关闭抽屉
   * @param restoreFocus 点击导航链接跳转时可传 false，交由页面导航接管焦点
   */
  function close(restoreFocus = true): void {
    if (!isOpen()) return;
    drawer.classList.remove('is-open');
    drawer.setAttribute('aria-hidden', 'true');
    trigger?.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('drawer-open');
    // 陷阱停用会把焦点归还打开前的三横线按钮
    trap.deactivate();
    if (restoreFocus) trigger?.focus();
  }

  /** 打开抽屉：焦点移入关闭按钮，Tab 循环限制在面板内 */
  function open(): void {
    if (isOpen()) return;
    drawer.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
    trigger?.setAttribute('aria-expanded', 'true');
    document.body.classList.add('drawer-open');
    // 面板首个可聚焦元素即关闭按钮，陷阱激活时会把焦点移过去
    trap.activate();
    closeButton?.focus();
  }

  // ESC 由焦点陷阱接管（只关最上层），Tab 循环也由陷阱负责
  const trap = createFocusTrap(panel, { onEscape: () => close() });

  trigger.addEventListener('click', open);
  overlay?.addEventListener('click', () => close());
  closeButton?.addEventListener('click', () => close());

  panel.addEventListener('click', (event) => {
    const link = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
    if (link) close(false);
  });
}
