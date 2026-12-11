/**
 * 通用焦点陷阱（弹窗与抽屉共用）
 *
 * 规范依据：《页面设计与交互规范 v3.0》§9.1 键盘地图 / §9.2 焦点管理。
 * - 激活时记录来源焦点，停用时归还（关闭后回到触发卡片 / 三横线）；
 * - Tab / Shift+Tab 在面板内循环，列表每次按键动态重建（弹窗内容会随翻页变化）；
 * - ESC 交给 `options.onEscape` 处理，并阻止事件继续冒泡，避免下层监听重复关闭；
 * - 多个陷阱同时存在时按激活顺序入栈，只有栈顶（最上层）响应键盘。
 */

/** 可聚焦元素候选选择器：覆盖原生可聚焦元素与显式 tabindex */
const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button',
  'input',
  'select',
  'textarea',
  'iframe',
  'audio[controls]',
  'video[controls]',
  '[contenteditable="true"]',
  '[tabindex]',
].join(',');

/** 焦点陷阱选项 */
export interface FocusTrapOptions {
  /** 按下 ESC 时执行；调用方负责只关闭最上层（自身 isOpen / hidden 判断即可幂等） */
  onEscape?: () => void;
}

/** 焦点陷阱实例 */
export interface FocusTrap {
  /** 激活陷阱：记录来源焦点、把焦点移入面板、开始循环 Tab 与接管 ESC */
  activate(): void;
  /** 停用陷阱：解绑监听并把焦点归还给激活前的元素 */
  deactivate(): void;
}

/** 栈内条目：面板根节点与 ESC 回调 */
interface TrapEntry {
  root: HTMLElement;
  onEscape?: () => void;
}

/** 激活中的陷阱栈：最后压入的是最上层，ESC / Tab 只交给它处理 */
const trapStack: TrapEntry[] = [];

/** 全局 keydown 是否已绑定（多个陷阱共用一份监听，避免重复绑定） */
let isListening = false;

/**
 * 动态收集面板内可聚焦元素。
 * 每次按键重新计算：弹窗翻页会替换媒体、增删切换按钮与来源链接。
 */
function collectFocusableElements(root: HTMLElement): HTMLElement[] {
  const candidates = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));

  return candidates.filter((element) => {
    // 面板内容被移除时节点仍在列表里，先兜底跳过，避免 focus() 抛错
    if (!document.contains(element)) return false;
    if (element.hasAttribute('hidden')) return false;
    if (element.hasAttribute('disabled')) return false;
    // 原生表单控件的 disabled 属性（hidden 分区内的控件也在此被排除）
    if ('disabled' in element && (element as unknown as { disabled: boolean }).disabled) return false;
    if (element.getAttribute('tabindex') === '-1') return false;
    if (element.getAttribute('aria-hidden') === 'true') return false;
    if (element.closest('[hidden]') !== null) return false;

    const style = window.getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    // display:none 的祖先会让元素没有布局盒，此时不可聚焦
    if (element.getClientRects().length === 0) return false;
    return true;
  });
}

/**
 * 全局 keydown 处理：只由栈顶陷阱响应。
 * 用捕获阶段绑定，避免页面内其它元素的 stopPropagation 让陷阱失效。
 */
function handleKeydown(event: KeyboardEvent): void {
  const top = trapStack[trapStack.length - 1];
  if (!top) return;

  if (event.key === 'Escape') {
    if (!top.onEscape) return;
    // 先截断冒泡，再交给调用方关闭自身（只关最上层）
    event.stopPropagation();
    top.onEscape();
    return;
  }

  if (event.key !== 'Tab') return;

  const focusables = collectFocusableElements(top.root);
  if (focusables.length === 0) {
    // 面板内暂无任何可聚焦元素：阻止焦点逃到背景页面
    event.preventDefault();
    return;
  }

  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement as HTMLElement | null;
  const inside = active !== null && top.root.contains(active);

  if (!inside) {
    // 焦点已丢失（例如被移除的节点），直接拉回面板两端
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return;
  }

  if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

/**
 * 创建一个焦点陷阱。
 * @param root 陷阱范围（弹窗 dialog 或抽屉面板）
 * @param options.onEscape 按下 ESC 时的回调，调用方负责只关闭最上层
 */
export function createFocusTrap(root: HTMLElement, options: FocusTrapOptions = {}): FocusTrap {
  const entry: TrapEntry = { root, onEscape: options.onEscape };
  /** 激活前的焦点来源，停用时归还 */
  let previousActive: HTMLElement | null = null;
  let active = false;

  const activate = (): void => {
    if (active) return;
    active = true;

    const current = document.activeElement;
    previousActive = current instanceof HTMLElement ? current : null;

    trapStack.push(entry);
    if (!isListening) {
      document.addEventListener('keydown', handleKeydown, true);
      isListening = true;
    }

    // 焦点移入面板：优先第一个可聚焦元素（弹窗/抽屉的关闭按钮均在最前）
    const focusables = collectFocusableElements(root);
    const target = focusables[0] ?? root;
    if (typeof target.focus === 'function') target.focus();
  };

  const deactivate = (): void => {
    if (!active) return;
    active = false;

    const stackIndex = trapStack.indexOf(entry);
    if (stackIndex >= 0) trapStack.splice(stackIndex, 1);

    if (trapStack.length === 0 && isListening) {
      document.removeEventListener('keydown', handleKeydown, true);
      isListening = false;
    }

    // 归还焦点：元素可能已被移除，需用 document.contains 兜底
    if (previousActive && document.contains(previousActive)) previousActive.focus();
    previousActive = null;
  };

  return { activate, deactivate };
}
