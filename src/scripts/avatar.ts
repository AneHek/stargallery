/** 信息卡头像轮播间隔（毫秒）：与首屏轮播保持一致 */
const AVATAR_INTERVAL = 4000;

/**
 * 读取头像 URL 列表
 * data-avatars 由 Astro 组件写入 JSON 字符串，路径已经过 assetPath() 处理，可直接使用
 * @param node 带 data-avatars 属性的容器
 */
function readAvatars(node: HTMLElement): string[] {
  const raw = node.dataset.avatars;
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is string => typeof item === 'string' && item.length > 0,
    );
  } catch {
    // JSON 由模板生成，正常不会出现；解析失败时静默降级为「无头像」
    return [];
  }
}

/**
 * 初始化导航条随机头像
 * Header 与抽屉共用同一份头像列表，页面加载时只抽一次并同步两处，
 * 避免两处各抽各的造成视觉跳变。「每次打开」指每次打开页面即重新随机。
 */
export function initNavAvatar(): void {
  const nodes = Array.from(
    document.querySelectorAll<HTMLElement>('[data-avatar-random]'),
  );
  if (nodes.length === 0) return;
  // 幂等保护：重复初始化不会重复抽签
  if (nodes[0].dataset.avatarRandomBound === '1') return;
  nodes.forEach((node) => {
    node.dataset.avatarRandomBound = '1';
  });

  const list = readAvatars(nodes[0]);
  if (list.length === 0) return;

  // 只抽一次：导航条两处显示同一张
  const picked = list[Math.floor(Math.random() * list.length)];
  nodes.forEach((node) => {
    const img = node.querySelector<HTMLImageElement>('img');
    if (img && img.getAttribute('src') !== picked) img.src = picked;
  });
}

/**
 * 初始化信息卡头像轮播
 * 多张头像按固定间隔切换，只有 is-active 的一张可见（淡入淡出由 CSS 负责）；
 * 后台标签页与 prefers-reduced-motion 下不自动播放，仅保留第一张。
 * @param root 带 data-avatar-carousel 的容器
 */
export function initAvatarCarousel(root: HTMLElement): void {
  const slides = Array.from(
    root.querySelectorAll<HTMLElement>('[data-avatar-slide]'),
  );
  if (slides.length < 2) return;
  // 幂等保护
  if (root.dataset.avatarCarouselBound === '1') return;
  root.dataset.avatarCarouselBound = '1';

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let index = 0;
  let timer: number | undefined;

  /** 渲染当前张：只有下标匹配的一张带 is-active */
  const render = (): void => {
    slides.forEach((slide, slideIndex) => {
      slide.classList.toggle('is-active', slideIndex === index);
    });
  };

  /** 停止自动播放 */
  const stop = (): void => {
    if (timer !== undefined) {
      window.clearInterval(timer);
      timer = undefined;
    }
  };

  /** 启动自动播放；reduced-motion 或后台标签页不启动 */
  const start = (): void => {
    stop();
    if (reducedMotion || document.hidden) return;
    timer = window.setInterval(() => {
      index = (index + 1) % slides.length;
      render();
    }, AVATAR_INTERVAL);
  };

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else start();
  });

  render();
  start();
}
