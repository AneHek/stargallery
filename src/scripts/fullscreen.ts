/** 可进入全屏的弹窗媒体节点：图片或嵌入视频 */
type FullscreenMedia = HTMLImageElement | HTMLIFrameElement;

/**
 * 退出当前全屏媒体；不在全屏状态时静默返回。
 * 关闭弹窗时调用，避免全屏层残留在页面上。
 */
export function exitMediaFullscreen(): void {
  if (!document.fullscreenElement || !document.exitFullscreen) return;
  // 浏览器可能因权限或用户手势拒绝退出，忽略失败即可
  void document.exitFullscreen().catch(() => undefined);
}

/**
 * 从双击事件目标向上查找媒体节点，避免点到计数、箭头等控件时误触发。
 */
function findMedia(target: EventTarget | null): FullscreenMedia | null {
  if (!(target instanceof Element)) return null;
  const element = target.closest('img, iframe');
  return element instanceof HTMLImageElement || element instanceof HTMLIFrameElement
    ? element
    : null;
}

/**
 * 给弹窗媒体区绑定双击全屏：双击图片 / iframe 进入全屏，再次双击或 Esc 退出。
 * 视频播放器自身的双击全屏能力保留（iframe 内部事件由播放器处理），
 * 仅在 iframe 元素本身被双击时走这里的全屏逻辑；不支持 Fullscreen API 时静默降级。
 */
export function bindMediaDoubleClick(container: HTMLElement | null): void {
  if (!container) return;

  container.addEventListener('dblclick', (event) => {
    // 已在全屏时，再次双击直接退出
    if (document.fullscreenElement) {
      exitMediaFullscreen();
      return;
    }

    const media = findMedia(event.target);
    if (!media?.requestFullscreen) return;
    // 需由用户手势触发，失败时保持原有查看行为不变
    void media.requestFullscreen().catch(() => undefined);
  });
}
