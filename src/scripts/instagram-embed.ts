/**
 * Instagram 帖子内嵌规则。
 *
 * media 里的「图片」字段如果填的是 IG 帖子链接（/p/<code>/、/reel/<code>/、/tv/<code>/），
 * 弹窗内不按图片渲染，而是插入官方 embed iframe：
 *   <div style="width:calc(100% - 切换按钮占用);overflow:hidden">
 *     <iframe src="https://www.instagram.com/p/<code>/embed/" style="width:100%;margin-top:-54px">
 *
 * 高度由 public/scripts/embed-min.js 通过 postMessage 自动回填（该脚本在 Modal.astro 中加载）。
 */

/** 帖子链接：https://www.instagram.com/p/DgnLHaSE3IB/（兼容 reel/tv 与查询串、结尾斜杠） */
const POST_PATTERN =
  /^https?:\/\/(?:www\.)?instagram\.com\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i;

/** 左右切换按钮占位：两个 44px 按钮 + 左右各 12px 内距 = 112px（与 global.css 保持一致） */
const CONTROL_GUTTER = 112;

/** 顶部信息栏高度：IG embed 自带作者栏，向上偏移裁掉 */
const TOP_CROP = 54;

/** embed iframe 未收到高度回填前的兜底高度 */
const FALLBACK_HEIGHT = 620;

export interface InstagramEmbedOptions {
  /** 媒体仅 1 项、左右切换按钮隐藏时，占满媒体区整宽 */
  fullWidth?: boolean;
  /** 无障碍标题 */
  title?: string;
}

/** 判断链接是否为 IG 帖子 */
export function isInstagramPost(url: string): boolean {
  return POST_PATTERN.test(url);
}

/**
 * 帖子链接 → 嵌入地址（帖子路径后追加 embed/）。
 * @returns 非 IG 帖子链接时返回 null
 */
export function toInstagramEmbed(url: string): string | null {
  const match = url.match(POST_PATTERN);
  if (!match) return null;
  const kind = match[1].toLowerCase() === 'reels' ? 'reel' : match[1].toLowerCase();
  const code = match[2];
  return `https://www.instagram.com/${kind}/${code}/embed/`;
}

/**
 * 在容器内渲染 IG 帖子 embed。
 * @param container 媒体容器（弹窗媒体区）
 * @param url 帖子链接
 * @param options 布局与文案选项
 * @returns 命中 IG 规则并已渲染时为 true；否则 false，由调用方回退到图片渲染
 */
export function renderInstagramPost(
  container: HTMLElement | null,
  url: string,
  options: InstagramEmbedOptions = {},
): boolean {
  const embed = toInstagramEmbed(url);
  if (!container || !embed) return false;

  // 外层裁剪溢出，避免 IG 自带头部与圆角留白露出
  const wrap = document.createElement('div');
  wrap.className = 'modal__ig';
  wrap.style.width = options.fullWidth ? '100%' : `calc(100% - ${CONTROL_GUTTER}px)`;
  wrap.style.overflow = 'hidden';

  const frame = document.createElement('iframe');
  frame.className = 'modal__ig-frame';
  frame.src = embed;
  frame.title = options.title ?? 'Instagram';
  frame.setAttribute('frameborder', '0');
  frame.setAttribute('scrolling', 'no');
  frame.setAttribute('allowtransparency', 'true');
  frame.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen');
  frame.setAttribute('loading', 'lazy');
  // 高度属性由 embed-min.js 回填为内容真实高度，这里只给首帧兜底
  frame.setAttribute('height', String(FALLBACK_HEIGHT));
  frame.style.width = '100%';
  frame.style.marginTop = `-${TOP_CROP}px`;
  frame.style.border = '0';

  wrap.append(frame);
  container.replaceChildren(wrap);
  return true;
}
