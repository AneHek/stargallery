/**
 * 初始化左侧抽屉导航
 * 打开：Header 三横线按钮；关闭：遮罩 / 关闭按钮 / ESC / 点击导航链接
 * 打开期间锁定 body 滚动。
 * v3.2：按用户决策「不考虑无障碍」，移除焦点陷阱与 aria 状态属性，只保留视觉开合与 ESC 关闭。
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

  const overlay = drawer.querySelector<HTMLElement>('[data-drawer-overlay]');
  const closeButton = drawer.querySelector<HTMLButtonElement>('[data-drawer-close]');

  /** 抽屉是否处于打开态 */
  const isOpen = (): boolean => drawer.classList.contains('is-open');

  /** 关闭抽屉 */
  function close(): void {
    if (!isOpen()) return;
    drawer.classList.remove('is-open');
    document.body.classList.remove('drawer-open');
  }

  /** 打开抽屉 */
  function open(): void {
    if (isOpen()) return;
    drawer.classList.add('is-open');
    document.body.classList.add('drawer-open');
  }

  trigger.addEventListener('click', open);
  overlay?.addEventListener('click', () => close());
  closeButton?.addEventListener('click', () => close());
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });

  drawer.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((link) => {
    link.addEventListener('click', () => close());
  });
}
