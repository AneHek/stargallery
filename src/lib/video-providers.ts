/**
 * 视频播放器规则表：按来源页 url 匹配域名、提取 ID、生成播放器 iframe 地址。
 * 未匹配域名返回 null，调用方静默进入「poster 封面」级联步骤。
 * duration 等角标由媒体项自带，与播放器无关。
 */

export interface ProviderMatch {
  /** 生成的 iframe 播放器地址 */
  embedUrl: string;
  /** 平台标识（用于 i18n / 日志） */
  provider: 'youtube' | 'bilibili' | 'vimeo' | 'tencent';
}

interface ProviderRule {
  /** 匹配来源页 url 的正则 */
  pattern: RegExp;
  /** 从匹配结果提取视频 ID，参数 raw 为 url 字符串、m 为 pattern 匹配 */
  extract: (raw: string, m: RegExpMatchArray) => string | null;
  /** 用 ID 生成播放器地址 */
  build: (id: string) => string;
}

/** YouTube 默认封面规格：sddefault（640×480）体积明显小于 maxresdefault，可降低外链加载耗时 */
export const YOUTUBE_POSTER_VARIANT = 'sddefault';

/** 各封面规格的正常像素尺寸（用于识别缺规格时返回的占位图） */
const YOUTUBE_POSTER_SIZES: Record<string, readonly [number, number]> = {
  maxresdefault: [1280, 720],
  sddefault: [640, 480],
  hqdefault: [480, 360],
  mqdefault: [320, 180],
  default: [120, 90],
};

/** YouTube 封面地址：/vi/<id>/<variant>.jpg（兼容 img.youtube.com 与 i.ytimg.com） */
const YOUTUBE_POSTER_PATTERN =
  /^https?:\/\/(?:img\.youtube\.com|i\.ytimg\.com)\/vi\/([^/?#]+)\/([a-z0-9]+)\.jpg/i;

/**
 * 依据实际加载出的像素尺寸识别「缺规格封面」并给出兜底地址。
 * 部分视频没有 sddefault，但 img.youtube.com 不返回 404，而是返回一张 120×90 的
 * 默认占位图（HTTP 200，`error` 事件不触发），只能通过 naturalWidth / naturalHeight 判断；
 * 尺寸与当前规格不符时降级为 hqdefault（480×360，YouTube 必有规格）。
 * @param url 当前图片地址
 * @param width 实际加载宽度（naturalWidth）
 * @param height 实际加载高度（naturalHeight）
 * @returns 兜底地址；规格正常、非 YouTube 封面或已是 hqdefault 时返回 null
 */
export function youtubePosterFallback(
  url: string,
  width: number,
  height: number,
): string | null {
  if (!url || width <= 0 || height <= 0) return null;
  const match = url.match(YOUTUBE_POSTER_PATTERN);
  if (!match) return null;
  const [, id, variant] = match;
  const expected = YOUTUBE_POSTER_SIZES[variant.toLowerCase()];
  // hqdefault 已是兜底规格，避免反复替换
  if (!expected || variant.toLowerCase() === 'hqdefault') return null;
  if (width === expected[0] && height === expected[1]) return null;
  return `https://img.youtube.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;
}

/**
 * 从 YouTube 来源页 url 提取视频 ID。
 * 支持 youtu.be/<id>、youtube.com/watch?v=<id>、/embed/<id>、/shorts/<id>、/v/<id>；
 * 非 YouTube 域名或无法识别时返回 null。
 * @param url 来源页地址
 * @returns 视频 ID 或 null
 */
export function extractYouTubeVideoId(url: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') return parsed.pathname.split('/').filter(Boolean)[0] ?? null;
    if (host !== 'youtube.com' && !host.endsWith('.youtube.com')) return null;
    const v = parsed.searchParams.get('v');
    if (v) return v;
    const match = parsed.pathname.match(/^\/(?:embed|shorts|v)\/([^/?#]+)/i);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

/**
 * 生成 YouTube 视频默认封面地址（poster 缺失时自动补充）。
 * @param url 来源页地址
 * @returns `https://img.youtube.com/vi/<id>/sddefault.jpg`；非 YouTube 返回 null
 */
export function youtubeDefaultPoster(url: string): string | null {
  const id = extractYouTubeVideoId(url);
  return id
    ? `https://img.youtube.com/vi/${encodeURIComponent(id)}/${YOUTUBE_POSTER_VARIANT}.jpg`
    : null;
}

/** 提取 URL 查询参数 */
function queryParam(url: string, key: string): string | null {
  try {
    return new URL(url).searchParams.get(key);
  } catch {
    return null;
  }
}

const RULES: ProviderRule[] = [
  {
    // youtu.be/<id> 或 youtube.com/watch?v=<id> 或 /embed/<id> / /shorts/<id>
    pattern: /(?:youtube\.com|youtu\.be)\/(?:watch\?|embed\/|shorts\/)?([^/?&#]+)/i,
    extract: (raw) => extractYouTubeVideoId(raw),
    build: (id) => `https://www.youtube.com/embed/${encodeURIComponent(id)}`,
  },
  {
    // bilibili.com/video/BVxxx 或 b23.tv/xxx；保留 cid/p 参数以定位分 P
    pattern: /bilibili\.com\/video\/(BV[0-9A-Za-z]+)|b23\.tv\//i,
    extract: (raw) => {
      const bv = raw.match(/(BV[0-9A-Za-z]+)/)?.[1] ?? null;
      return bv;
    },
    build: (id) => `https://player.bilibili.com/player.html?bvid=${encodeURIComponent(id)}&autoplay=0`,
  },
  {
    // vimeo.com/<id>
    pattern: /vimeo\.com\/(\d+)/i,
    extract: (raw) => raw.match(/vimeo\.com\/(\d+)/i)?.[1] ?? null,
    build: (id) => `https://player.vimeo.com/video/${encodeURIComponent(id)}`,
  },
  {
    // 腾讯视频：v.qq.com/x/page/<vid>.html（也兼容 /x/cover/ 与已是 iframe?vid= 的地址）
    pattern: /v\.qq\.com\/(?:x\/(?:page|cover)\/|iframe\/player\.html\?vid=)([0-9A-Za-z]+)/i,
    extract: (raw) =>
      queryParam(raw, 'vid') ??
      raw.match(/v\.qq\.com\/x\/(?:page|cover)\/([0-9A-Za-z]+)/i)?.[1] ??
      null,
    build: (id) => `https://v.qq.com/iframe/player.html?vid=${encodeURIComponent(id)}`,
  },
];

/** 按来源页地址匹配播放器；未匹配返回 null */
export function matchVideoProvider(url: string): ProviderMatch | null {
  if (!url) return null;
  for (let i = 0; i < RULES.length; i += 1) {
    const rule = RULES[i];
    if (!rule.pattern.test(url)) continue;
    const match = url.match(rule.pattern);
    if (!match) continue;
    const id = rule.extract(url, match);
    if (!id) continue;
    // 规则顺序与平台标识一一对应；新增规则时需同步补齐此表
    const provider = (['youtube', 'bilibili', 'vimeo', 'tencent'] as const)[i];
    return { embedUrl: rule.build(id), provider };
  }
  return null;
}
