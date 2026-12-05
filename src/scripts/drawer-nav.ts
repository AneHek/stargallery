/** 可聚焦元素选择器：用于抽屉内的焦点陷阱 */
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * 初始化左侧抽屉导航
 * 打开：Header 三横线按钮；关闭：遮罩 / 关闭按钮 / ESC / 点击导航链接
 * 打开期间锁定 body 滚动并把焦点限制在抽屉面板内，关闭后焦点归还按钮
 */
export function initDrawerNav(): void {
  const drawer = document.querySelector<HTMLElement>('[data-drawer]');
  const trigger = document.querySelector<HTMLButtonElement>('[data-drawer-open]');
  if (!drawer || !trigger) return;

  const panel = drawer.querySelector<HTMLElement>('[data-drawer-panel]');
  const overlay = drawer.querySelector<HTMLElement>('[data-drawer-overlay]');
  const closeButton = drawer.querySelector<HTMLButtonElement>('[data-drawer-close]');
  if (!panel) return;

  const isOpen = (): boolean => drawer.classList.contains('is-open');

  const open = (): void => {
    if (isOpen()) return;
    drawer.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
    trigger.setAttribute('aria-expanded', 'true');
    document.body.classList.add('drawer-open');
    closeButton?.focus();
  };

  /** 关闭抽屉；点击链接跳转时不需要归还焦点 */
  const close = (restoreFocus = true): void => {
    if (!isOpen()) return;
    drawer.classList.remove('is-open');
    drawer.setAttribute('aria-hidden', 'true');
    trigger.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('drawer-open');
    if (restoreFocus) trigger.focus();
  };

  trigger.addEventListener('click', open);
  overlay?.addEventListener('click', () => close());
  closeButton?.addEventListener('click', () => close());

  panel.addEventListener('click', (event) => {
    const link = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
    if (link) close(false);
  });

  document.addEventListener('keydown', (event) => {
    if (!isOpen()) return;

    if (event.key === 'Escape') {
      close();
      return;
    }
    if (event.key !== 'Tab') return;

    const focusables = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (!focusables.length) return;

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;
    const inside = active ? panel.contains(active) : false;

    if (event.shiftKey && (!inside || active === first)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (!inside || active === last)) {
      event.preventDefault();
      first.focus();
    }
  });
}
